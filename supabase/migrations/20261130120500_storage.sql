-- Storage buckets. Files are stored under '<user_id>/...' so ownership is checked by path.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-photos', 'listing-photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-qr', 'payment-qr', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('task-proofs', 'task-proofs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "own uploads: listing photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own deletes: listing photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "own uploads: avatars" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own updates: avatars" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "admins manage payment qr" on storage.objects for all to authenticated
  using (bucket_id = 'payment-qr' and public.is_admin(array['finance']))
  with check (bucket_id = 'payment-qr' and public.is_admin(array['finance']));

create policy "own uploads: task proofs" on storage.objects for insert to authenticated
  with check (bucket_id = 'task-proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "read task proofs" on storage.objects for select to authenticated
  using (bucket_id = 'task-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
