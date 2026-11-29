-- =====================================================================
-- ROOM PHOTO UPLOAD (Supabase Storage)  -  run ONCE
-- Supabase -> SQL Editor -> New query -> paste -> Run
-- Creates a public bucket "room-images". Only admins can upload / change / delete.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-images', 'room-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "room_images_read"   on storage.objects;
drop policy if exists "room_images_insert" on storage.objects;
drop policy if exists "room_images_update" on storage.objects;
drop policy if exists "room_images_delete" on storage.objects;

create policy "room_images_read"   on storage.objects for select
  using (bucket_id = 'room-images');
create policy "room_images_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'room-images' and public.is_admin());
create policy "room_images_update" on storage.objects for update to authenticated
  using (bucket_id = 'room-images' and public.is_admin())
  with check (bucket_id = 'room-images' and public.is_admin());
create policy "room_images_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'room-images' and public.is_admin());
