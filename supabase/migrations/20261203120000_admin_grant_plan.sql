-- Admin can grant a seller plan for free (launch offer: "Pro" free for 30 days).
-- Grants are ordinary seller_subscriptions rows with amount 0, so seller_plan() and quotas just work.

create or replace function public.admin_sellers(p_query text default null)
returns table (id uuid, name text, type text, verified_at timestamptz, created_at timestamptz,
               listings_active bigint, plan_id text, plan_name text, plan_ends_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  return query
  select s.id, s.name, s.type, s.verified_at, s.created_at,
         (select count(*) from public.listings l where l.seller_id = s.id and l.status = 'active'),
         cur.plan_id, cur.plan_name, cur.ends_at
  from public.sellers s
  left join lateral (
    -- ends_at = end of the whole chain of renewals of this plan, not only the current period
    select ss.plan_id, p.name as plan_name,
           (select max(x.ends_at) from public.seller_subscriptions x
             where x.seller_id = s.id and x.plan_id = ss.plan_id and x.status = 'active') as ends_at
    from public.seller_subscriptions ss
    join public.seller_plans p on p.id = ss.plan_id
    where ss.seller_id = s.id and ss.status = 'active' and ss.starts_at <= now() and ss.ends_at > now()
    order by p.sort desc, ss.ends_at desc
    limit 1
  ) cur on true
  where coalesce(s.is_demo, false) = false
    and (nullif(btrim(p_query), '') is null or s.name ilike '%' || btrim(p_query) || '%')
  order by s.created_at desc
  limit 200;
end;
$$;

create or replace function public.admin_grant_plan(p_seller uuid, p_plan text, p_days int, p_note text default null)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_id uuid;
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  if p_days is null or p_days < 1 or p_days > 366 then raise exception 'days must be 1..366'; end if;
  if p_plan = 'free' or not exists (select 1 from public.seller_plans where id = p_plan) then
    raise exception 'unknown plan';
  end if;
  if not exists (select 1 from public.sellers where id = p_seller) then raise exception 'unknown seller'; end if;
  -- Extend after the current period of the same plan, like a paid renewal.
  select greatest(now(), coalesce(max(ends_at), now())) into v_start
  from public.seller_subscriptions
  where seller_id = p_seller and plan_id = p_plan and status = 'active' and ends_at > now();
  v_end := v_start + make_interval(days => p_days);
  insert into public.seller_subscriptions
    (seller_id, plan_id, amount_minor, duration_days, status, starts_at, ends_at, confirmed_at, confirmed_by, admin_note)
  values (p_seller, p_plan, 0, p_days, 'active', v_start, v_end, now(), auth.uid(),
          coalesce(nullif(btrim(p_note), ''), 'Бесплатно (акция для магазинов)'))
  returning id into v_id;
  perform public.audit('grant_plan', 'seller_subscription', v_id::text,
                       jsonb_build_object('seller', p_seller, 'plan', p_plan, 'days', p_days, 'note', p_note));
  return v_end;
end;
$$;

revoke all on function public.admin_sellers(text) from public, anon;
revoke all on function public.admin_grant_plan(uuid, text, int, text) from public, anon;
grant execute on function public.admin_sellers(text) to authenticated;
grant execute on function public.admin_grant_plan(uuid, text, int, text) to authenticated;
