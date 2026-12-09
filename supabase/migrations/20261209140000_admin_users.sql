-- Admin "Users": list with email / sign-in method / last sign-in, and aggregate stats.
-- auth.users is not readable from the client, so both functions are security definer and check the admin role.
-- Emails are personal data: only owner and operator roles (not finance).

create or replace function public.admin_users_stats()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare r jsonb;
begin
  if not public.is_admin(array['owner','operator']) then raise exception 'not allowed'; end if;
  with u as (
    select p.id, p.created_at, p.gender, p.onboarding_status, p.status,
           case when au.raw_app_meta_data ? 'telegram_id' then 'telegram'
                else coalesce(au.raw_app_meta_data->>'provider', 'email') end as provider,
           greatest(au.last_sign_in_at, (select max(e.created_at) from public.events e where e.user_id = p.id)) as last_active,
           (select e.platform from public.events e where e.user_id = p.id and e.platform is not null
              order by e.created_at desc limit 1) as platform
    from public.profiles p join auth.users au on au.id = p.id
  )
  select jsonb_build_object(
    'total', (select count(*) from u),
    'new_1d', (select count(*) from u where created_at >= now() - interval '1 day'),
    'new_7d', (select count(*) from u where created_at >= now() - interval '7 days'),
    'new_30d', (select count(*) from u where created_at >= now() - interval '30 days'),
    'dau', (select count(*) from u where last_active >= now() - interval '1 day'),
    'wau', (select count(*) from u where last_active >= now() - interval '7 days'),
    'mau', (select count(*) from u where last_active >= now() - interval '30 days'),
    'blocked', (select count(*) from u where status = 'blocked'),
    'by_provider', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select provider k, count(*) n from u group by 1) x),
    'by_platform', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(platform, 'unknown') k, count(*) n from u group by 1) x),
    'by_onboarding', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select onboarding_status k, count(*) n from u group by 1) x),
    'by_gender', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(gender, 'unknown') k, count(*) n from u group by 1) x),
    'with_orders', (select count(distinct buyer_id) from public.orders where buyer_id in (select id from u)),
    'with_favorites', (select count(distinct user_id) from public.favorites),
    'with_swipes', (select count(distinct user_id) from public.swipes),
    'daily_signups', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date,
        'n', (select count(*) from u where u.created_at::date = g::date)) order by g), '[]'::jsonb)
        from generate_series((now() - interval '13 days')::date, now()::date, interval '1 day') g)
  ) into r;
  return r;
end;
$$;

create or replace function public.admin_users_list(p_search text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v_q text := lower(trim(coalesce(p_search, '')));
  v_total int;
  v_rows jsonb;
begin
  if not public.is_admin(array['owner','operator']) then raise exception 'not allowed'; end if;
  with u as (
    select p.id, au.email, p.display_name, p.created_at, au.last_sign_in_at, p.gender, p.onboarding_status, p.status,
           au.raw_user_meta_data->>'telegram_username' as tg,
           case when au.raw_app_meta_data ? 'telegram_id' then 'telegram'
                else coalesce(au.raw_app_meta_data->>'provider', 'email') end as provider,
           (select e.platform from public.events e where e.user_id = p.id and e.platform is not null
              order by e.created_at desc limit 1) as platform,
           (select count(*) from public.orders o where o.buyer_id = p.id) as orders,
           (select count(*) from public.favorites f where f.user_id = p.id) as favorites
    from public.profiles p join auth.users au on au.id = p.id
    where v_q = '' or lower(coalesce(au.email, '')) like '%' || v_q || '%'
       or lower(coalesce(p.display_name, '')) like '%' || v_q || '%'
       or lower(coalesce(au.raw_user_meta_data->>'telegram_username', '')) like '%' || replace(v_q, '@', '') || '%'
  ), page as (
    select * from u order by last_sign_in_at desc nulls last, created_at desc
    limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset)
  )
  select (select count(*) from u),
         coalesce((select jsonb_agg(to_jsonb(page) order by page.last_sign_in_at desc nulls last, page.created_at desc) from page), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;

revoke all on function public.admin_users_stats() from public, anon;
revoke all on function public.admin_users_list(text, int, int) from public, anon;
grant execute on function public.admin_users_stats() to authenticated;
grant execute on function public.admin_users_list(text, int, int) to authenticated;
