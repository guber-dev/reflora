-- Merging a Telegram account into a Google/Apple account (admin only).
--
-- Case: a person used the Telegram mini app (own user, synthetic email) and also has a Google/Apple account.
-- Linking Google to the Telegram user fails ("identity exists"), so an admin merges the Telegram user INTO the
-- Google/Apple user: all data moves over, and from then on signing in through Telegram opens the Google/Apple
-- user (telegram-auth looks the Telegram id up in telegram_accounts). The emptied Telegram user stays, marked blocked.

-- Telegram id -> user it signs into. Written only by admin_merge_accounts; read only by service_role
-- (edge functions). No RLS policies: clients see nothing.
create table if not exists public.telegram_accounts (
  telegram_id bigint primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  merged_from uuid,
  merged_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists telegram_accounts_user_idx on public.telegram_accounts(user_id);
alter table public.telegram_accounts enable row level security;
revoke all on public.telegram_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_accounts to service_role;

-- What would be merged: both accounts with counts, so the admin sees what moves before confirming.
-- p_telegram: "@username", "username" or numeric Telegram id; p_email: email of the Google/Apple account.
create or replace function public.admin_merge_preview(p_telegram text, p_email text)
returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  v_tg text := lower(regexp_replace(trim(coalesce(p_telegram, '')), '^@', ''));
  v_from auth.users;
  v_to auth.users;
  v_n int;
begin
  if not public.is_admin(array['owner']) then raise exception 'not allowed'; end if;
  if v_tg = '' or coalesce(trim(p_email), '') = '' then raise exception 'telegram and email required'; end if;

  select count(*) into v_n from auth.users u
  where u.raw_app_meta_data ? 'telegram_id'
    and (u.raw_app_meta_data->>'telegram_id' = v_tg or lower(u.raw_user_meta_data->>'telegram_username') = v_tg);
  if v_n = 0 then raise exception 'telegram account not found'; end if;
  if v_n > 1 then raise exception 'several telegram accounts match, use the numeric id'; end if;
  select * into v_from from auth.users u
  where u.raw_app_meta_data ? 'telegram_id'
    and (u.raw_app_meta_data->>'telegram_id' = v_tg or lower(u.raw_user_meta_data->>'telegram_username') = v_tg);

  select * into v_to from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
  if v_to.id is null then raise exception 'email account not found'; end if;
  if v_to.raw_app_meta_data ? 'telegram_id' then raise exception 'target is a telegram account'; end if;
  if not exists (select 1 from public.profiles where id = v_to.id and status = 'active' and deleted_at is null) then
    raise exception 'target is not active';
  end if;
  if v_to.id = v_from.id then raise exception 'same account'; end if;

  return jsonb_build_object(
    'from', public.merge_account_summary(v_from.id),
    'to', public.merge_account_summary(v_to.id),
    'telegram_id', (v_from.raw_app_meta_data->>'telegram_id')::bigint,
    'telegram_username', v_from.raw_user_meta_data->>'telegram_username',
    'to_email', v_to.email,
    'conflict', (exists (select 1 from public.sellers where user_id = v_from.id)
                 and exists (select 1 from public.sellers where user_id = v_to.id))
  );
end $$;

-- Internal: one account's name and how much data it has.
create or replace function public.merge_account_summary(p_user uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.display_name,
    'created_at', p.created_at,
    'shop', (select s.name from public.sellers s where s.user_id = p.id),
    'listings', (select count(*) from public.listings l join public.sellers s on s.id = l.seller_id where s.user_id = p.id),
    'orders', (select count(*) from public.orders o where o.buyer_id = p.id),
    'favorites', (select count(*) from public.favorites f where f.user_id = p.id),
    'addresses', (select count(*) from public.addresses a where a.user_id = p.id),
    'points', (select coalesce(sum(x.amount), 0) from public.points_ledger x where x.user_id = p.id)
  )
  from public.profiles p where p.id = p_user;
$$;

-- Moves everything of p_from (a Telegram user) to p_to and points the Telegram id at p_to. One transaction:
-- any conflict aborts the whole merge and nothing changes.
create or replace function public.admin_merge_accounts(p_from uuid, p_to uuid)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_tg bigint;
  r record;
begin
  if not public.is_admin(array['owner']) then raise exception 'not allowed'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'bad accounts'; end if;
  select (raw_app_meta_data->>'telegram_id')::bigint into v_tg from auth.users where id = p_from;
  if v_tg is null then raise exception 'source is not a telegram account'; end if;
  if not exists (select 1 from auth.users where id = p_to and not (raw_app_meta_data ? 'telegram_id')) then
    raise exception 'target must be a google/apple account';
  end if;
  if not exists (select 1 from public.profiles where id = p_to and status = 'active' and deleted_at is null) then
    raise exception 'target is not active';
  end if;
  if exists (select 1 from public.admin_users where user_id = p_from) then raise exception 'source is an admin'; end if;
  if exists (select 1 from public.sellers where user_id = p_from) and exists (select 1 from public.sellers where user_id = p_to) then
    raise exception 'both accounts have a shop';
  end if;
  -- Serialize merges touching these users.
  perform 1 from public.profiles where id in (p_from, p_to) order by id for update;

  -- Tables with a uniqueness on the user: keep the target's row on conflict, drop the source's.
  insert into public.favorites (user_id, listing_id, created_at)
    select p_to, listing_id, created_at from public.favorites where user_id = p_from
    on conflict do nothing;
  delete from public.favorites where user_id = p_from;

  insert into public.user_preferences
    select (jsonb_populate_record(null::public.user_preferences, to_jsonb(up) || jsonb_build_object('user_id', p_to))).*
    from public.user_preferences up where up.user_id = p_from
    on conflict do nothing;
  delete from public.user_preferences where user_id = p_from;

  update public.private_contacts set user_id = p_to
    where user_id = p_from and not exists (select 1 from public.private_contacts where user_id = p_to);
  delete from public.private_contacts where user_id = p_from;

  -- Referrals: the target keeps its own referrer; no self-referral between the two.
  delete from public.referrals where (referee_id = p_from and referrer_id = p_to) or (referee_id = p_to and referrer_id = p_from);
  update public.referrals set referee_id = p_to
    where referee_id = p_from and not exists (select 1 from public.referrals where referee_id = p_to);
  delete from public.referrals where referee_id = p_from;

  -- Blocks and connections between the two disappear; others move unless the target already has the same.
  delete from public.user_blocks where (blocker_id = p_from and blocked_id = p_to) or (blocker_id = p_to and blocked_id = p_from);
  insert into public.user_blocks
    select (jsonb_populate_record(null::public.user_blocks, to_jsonb(b)
      || jsonb_build_object('blocker_id', case when b.blocker_id = p_from then p_to else b.blocker_id end,
                            'blocked_id', case when b.blocked_id = p_from then p_to else b.blocked_id end))).*
    from public.user_blocks b where p_from in (b.blocker_id, b.blocked_id)
    on conflict do nothing;
  delete from public.user_blocks where p_from in (blocker_id, blocked_id);

  delete from public.connections where (requester_id = p_from and addressee_id = p_to) or (requester_id = p_to and addressee_id = p_from);
  delete from public.connections c where p_from in (c.requester_id, c.addressee_id) and c.status in ('pending', 'active')
    and exists (select 1 from public.connections t where t.status in ('pending', 'active')
                and least(t.requester_id, t.addressee_id) = least(p_to, case when c.requester_id = p_from then c.addressee_id else c.requester_id end)
                and greatest(t.requester_id, t.addressee_id) = greatest(p_to, case when c.requester_id = p_from then c.addressee_id else c.requester_id end));

  -- Every other reference to the user (sellers, orders, addresses, points, swipes...): repoint.
  -- Found from the catalog so tables added later are covered. Never moved: admin_users, and the columns that
  -- record who did an admin action (history stays as it was).
  for r in
    select n.nspname as sch, t.relname as tbl, a.attname as col
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass
      and c.conrelid not in ('public.admin_users'::regclass, 'public.telegram_accounts'::regclass)
      and a.attname not in ('admin_id', 'changed_by', 'verified_by', 'resolved_by', 'confirmed_by', 'paid_by', 'created_by', 'reviewed_by', 'merged_by')
  loop
    execute format('update %I.%I set %I = $1 where %I = $2', r.sch, r.tbl, r.col, r.col) using p_to, p_from;
  end loop;

  -- Profile: fill the target's empty fields from the source; the target keeps its own referral code.
  update public.profiles t set
    display_name = coalesce(nullif(t.display_name, ''), f.display_name),
    avatar_path = coalesce(t.avatar_path, f.avatar_path),
    gender = coalesce(t.gender, f.gender),
    birth_date = coalesce(t.birth_date, f.birth_date),
    city_id = coalesce(t.city_id, f.city_id),
    start_intent = coalesce(t.start_intent, f.start_intent),
    onboarding_status = case when t.onboarding_status = 'completed' or f.onboarding_status = 'completed' then 'completed' else t.onboarding_status end,
    updated_at = now()
  from public.profiles f
  where t.id = p_to and f.id = p_from;

  -- Telegram now signs into the target (also any earlier merges that pointed at the source).
  update public.telegram_accounts set user_id = p_to where user_id = p_from;
  insert into public.telegram_accounts (telegram_id, user_id, merged_from, merged_by)
    values (v_tg, p_to, p_from, auth.uid())
    on conflict (telegram_id) do update set user_id = excluded.user_id, merged_from = excluded.merged_from, merged_by = excluded.merged_by;

  -- The emptied Telegram user can no longer be used on its own.
  -- Its open sessions end now (refresh tokens go with them), so the mini app signs in again into the target.
  update public.profiles set status = 'blocked', deleted_at = now(), updated_at = now() where id = p_from;
  delete from auth.sessions where user_id = p_from;

  perform public.audit('merge_accounts', 'profile', p_to::text, jsonb_build_object('from', p_from, 'telegram_id', v_tg));
end $$;

revoke all on function public.admin_merge_preview(text, text) from public, anon;
revoke all on function public.merge_account_summary(uuid) from public, anon, authenticated;
revoke all on function public.admin_merge_accounts(uuid, uuid) from public, anon;
grant execute on function public.admin_merge_preview(text, text) to authenticated;
grant execute on function public.admin_merge_accounts(uuid, uuid) to authenticated;

-- Deleting the account a Telegram id was merged into also frees that Telegram id: the next Telegram sign-in
-- then starts a fresh account instead of failing. Same function as in 20261201090000, plus that one line.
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
  delete from public.telegram_accounts where user_id = uid;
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
