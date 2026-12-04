-- Продавец может удалить свой букет, пока он на проверке, в черновике или отклонён.
-- Опубликованные (active/sold/hidden) удалить нельзя; букеты с заказами не удаляются (внешний ключ).
drop policy if exists "delete own unpublished listing" on public.listings;
create policy "delete own unpublished listing" on public.listings for delete
  using (seller_id = public.my_seller_id() and status in ('draft', 'pending_review', 'rejected'));
