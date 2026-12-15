begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "owner can list menu photos" on storage.objects for select to authenticated
  using (case when bucket_id = 'menu-photos' then public.has_role(((storage.foldername(name))[1])::uuid, 'owner') else false end);

create policy "owner can add menu photos" on storage.objects for insert to authenticated
  with check (case when bucket_id = 'menu-photos' then public.has_role(((storage.foldername(name))[1])::uuid, 'owner') else false end);

create policy "owner can delete menu photos" on storage.objects for delete to authenticated
  using (case when bucket_id = 'menu-photos' then public.has_role(((storage.foldername(name))[1])::uuid, 'owner') else false end);

commit;