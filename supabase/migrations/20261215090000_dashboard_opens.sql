-- Admin dashboard: add launches («app_opened») and sign-ins («sign_in») by source. Same function otherwise.
create or replace function public.admin_dashboard(p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 90)));
  r jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'period_days', greatest(1, least(p_days, 90)),
    'users_total', (select count(*) from public.profiles),
    'users_new', (select count(*) from public.profiles where created_at >= v_since),
    'sellers_total', (select count(*) from public.sellers where not is_demo),
    'listings_active', (select count(*) from public.listings where status = 'active'),
    'listings_pending', (select count(*) from public.listings where status = 'pending_review'),
    'payments_to_check', (select count(*) from public.orders where status = 'awaiting_confirmation'),
    'orders_new', (select count(*) from public.orders where created_at >= v_since),
    'orders_paid', (select count(*) from public.orders where created_at >= v_since
                    and status in ('paid','accepted','in_delivery','ready_for_pickup','completed')),
    'orders_completed', (select count(*) from public.orders where created_at >= v_since and status = 'completed'),
    'gmv_minor', (select coalesce(sum(total_minor), 0) from public.orders where created_at >= v_since
                  and status in ('paid','accepted','in_delivery','ready_for_pickup','completed')),
    'points_issued', (select coalesce(sum(amount), 0) from public.points_ledger where created_at >= v_since and amount > 0),
    'funnel', (select coalesce(jsonb_object_agg(name, n), '{}'::jsonb) from (
                 select name, count(distinct coalesce(user_id::text, anon_id)) as n
                 from public.events where created_at >= v_since
                   and name in ('listing_impression','swipe','listing_opened','checkout_started','order_created','payment_claimed','payment_confirmed','order_completed','share_created','share_opened','signup_completed')
                 group by name) f),
    -- Launches and sign-ins by where the app runs (ios / telegram / web), from app events (2026-12-15).
    'opens', (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb) from (
                 select coalesce(props->>'source', platform, 'unknown') as src, count(*) as n
                 from public.events where created_at >= v_since and name = 'app_opened' group by 1) o),
    'opens_people', (select count(distinct coalesce(user_id::text, anon_id)) from public.events
                     where created_at >= v_since and name = 'app_opened'),
    'sign_ins', (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb) from (
                 select coalesce(props->>'source', platform, 'unknown') || ' · ' || coalesce(props->>'provider', '?') as src, count(*) as n
                 from public.events where created_at >= v_since and name = 'sign_in' group by 1) s),
    'swipes', (select coalesce(jsonb_object_agg(direction, n), '{}'::jsonb) from (
                 select direction, count(*) as n from public.swipes where created_at >= v_since group by direction) s),
    'daily', (select coalesce(jsonb_agg(d order by d->>'day'), '[]'::jsonb) from (
                 select jsonb_build_object('day', g::date,
                   'orders', (select count(*) from public.orders o where o.created_at::date = g::date),
                   'visitors', (select count(distinct coalesce(e.user_id::text, e.anon_id)) from public.events e where e.created_at::date = g::date)) d
                 from generate_series(v_since::date, now()::date, interval '1 day') g) x)
  ) into r;
  return r;
end;
$$;
