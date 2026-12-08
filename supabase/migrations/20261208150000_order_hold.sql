-- Короткая бронь букета: 2 минуты с момента, как покупатель открыл оплату (QR/реквизиты),
-- и возможность забронировать снова, если время вышло, а букет ещё свободен.
insert into public.settings (key, value, comment)
values ('order.reserve_minutes', '2', 'Сколько минут букет держится за неоплаченным заказом (после перехода к оплате)');

create or replace function public.extend_order_hold(p_order uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_min int;
  v_until timestamptz;
begin
  select * into o from public.orders where id = p_order and buyer_id = auth.uid() for update;
  if o.id is null then raise exception 'order not found'; end if;
  if o.status <> 'created' then raise exception 'order is not awaiting payment'; end if;
  -- истёкшая бронь: букет должен быть всё ещё свободен (сам заказ при истёкшей брони в расчёте не участвует)
  if o.reserved_until < now() and public.listing_available_qty(o.listing_id) < 1 then
    raise exception 'listing reserved';
  end if;
  v_min := public.setting_num('order.reserve_minutes', 2)::int;
  v_until := now() + make_interval(mins => v_min);
  update public.orders set reserved_until = v_until where id = o.id;
  return v_until;
end;
$$;
revoke execute on function public.extend_order_hold(uuid) from public, anon;
grant execute on function public.extend_order_hold(uuid) to authenticated;
