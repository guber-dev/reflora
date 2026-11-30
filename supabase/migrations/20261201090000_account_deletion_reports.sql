-- Account deletion (App Store guideline 5.1.1(v)) and listing reports (guideline 1.2).

-- ---------------------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------------------
-- Orders, payments and the points ledger are financial records that must outlive the account,
-- so the profile row stays (anonymised) while the sign-in identity in auth.users is removed.
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check check (status in ('active', 'blocked', 'deleted'));
alter table public.profiles add column if not exists deleted_at timestamptz;

-- Let delete_my_account change server-owned fields.
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin() and coalesce(current_setting('reflora.deleting_account', true), '') <> 'on' then
    new.referral_code := old.referral_code;
    new.status := old.status;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;

  -- Unpaid orders are cancelled; paid ones stay with the seller and the operator.
  update public.orders set status = 'cancelled', cancel_reason = 'account_deleted', cancelled_at = now()
  where buyer_id = uid and status in ('created', 'awaiting_confirmation');

  -- The seller's bouquets leave the feed.
  update public.listings set status = 'hidden'
  where seller_id in (select id from public.sellers where user_id = uid)
    and status in ('draft', 'pending_review', 'active');
  update public.sellers set status = 'blocked', contact_whatsapp = null, contact_telegram = null
  where user_id = uid;

  -- Personal data.
  delete from public.private_contacts where user_id = uid;
  update public.addresses set deleted_at = coalesce(deleted_at, now()) where user_id = uid;
  delete from public.favorites where user_id = uid;
  delete from public.user_preferences where user_id = uid;
  delete from public.connections where requester_id = uid or addressee_id = uid;
  delete from public.user_blocks where blocker_id = uid or blocked_id = uid;
  delete from public.admin_users where user_id = uid;
  update public.events set user_id = null where user_id = uid;

  perform set_config('reflora.deleting_account', 'on', true);
  update public.profiles
  set display_name = null, avatar_path = null, gender = null, start_intent = null,
      accept_gifts = false, status = 'deleted', deleted_at = now(),
      referral_code = 'deleted-' || replace(uid::text, '-', '')
  where id = uid;
  perform set_config('reflora.deleting_account', 'off', true);

  -- Sign-in identity (Google / Apple link, email). Sessions die with it.
  delete from auth.users where id = uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Listing reports
-- ---------------------------------------------------------------------------
create or replace function public.report_listing(p_listing uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason required'; end if;
  if not exists (select 1 from public.listings where id = p_listing) then raise exception 'listing not found'; end if;
  -- One open report per user and listing.
  if exists (select 1 from public.reports where reporter_id = auth.uid() and target_type = 'listing'
             and target_id = p_listing and status = 'open') then
    return;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (auth.uid(), 'listing', p_listing, left(trim(p_reason), 500));
end;
$$;
revoke execute on function public.report_listing(uuid, text) from public, anon;
grant execute on function public.report_listing(uuid, text) to authenticated;

-- Admin: hide the bouquet (and close every open report on it) or dismiss one report.
create or replace function public.resolve_listing_report(p_report uuid, p_hide boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_target uuid;
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  select target_id into v_target from public.reports where id = p_report and target_type = 'listing';
  if v_target is null then raise exception 'report not found'; end if;

  if p_hide then
    update public.listings set status = 'hidden' where id = v_target and status <> 'sold';
    update public.reports set status = 'resolved', resolution = 'listing_hidden', resolved_by = auth.uid(), resolved_at = now()
    where target_type = 'listing' and target_id = v_target and status = 'open';
  else
    update public.reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now()
    where id = p_report and status = 'open';
  end if;
  perform public.audit(case when p_hide then 'hide_reported_listing' else 'dismiss_report' end,
                       'report', p_report::text, jsonb_build_object('listing', v_target));
end;
$$;
revoke execute on function public.resolve_listing_report(uuid, boolean) from public, anon;
grant execute on function public.resolve_listing_report(uuid, boolean) to authenticated;
