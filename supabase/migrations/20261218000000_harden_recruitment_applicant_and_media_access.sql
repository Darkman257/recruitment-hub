-- Applied to the connected Omega / NEXUS Supabase project on 2026-12-18.
-- Candidate PII must never be accessible through the anon role.
-- Keep the existing is_nexus_owner() authorization contract used by Omega recruitment.

drop policy if exists "Allow anon insert applicants" on public.applicants;
drop policy if exists "Allow anon read applicants" on public.applicants;
drop policy if exists "Allow anon update applicants" on public.applicants;
drop policy if exists "Enable delete for authenticated users" on public.applicants;
drop policy if exists "Enable insert for authenticated users" on public.applicants;
drop policy if exists "Enable read access for authenticated users" on public.applicants;
drop policy if exists "Enable update for authenticated users" on public.applicants;

create policy "nexus_owner_select_applicants"
  on public.applicants for select to authenticated
  using (public.is_nexus_owner());
create policy "nexus_owner_insert_applicants"
  on public.applicants for insert to authenticated
  with check (public.is_nexus_owner());
create policy "nexus_owner_update_applicants"
  on public.applicants for update to authenticated
  using (public.is_nexus_owner())
  with check (public.is_nexus_owner());
create policy "nexus_owner_delete_applicants"
  on public.applicants for delete to authenticated
  using (public.is_nexus_owner());

drop policy if exists "Allow full access for authenticated staff" on public.recruitment_profiles;
create policy "nexus_owner_all_recruitment_profiles"
  on public.recruitment_profiles for all to authenticated
  using (public.is_nexus_owner())
  with check (public.is_nexus_owner());

drop policy if exists "Authenticated users can view recruitment media" on storage.objects;
drop policy if exists "Authenticated users can upload recruitment media" on storage.objects;
drop policy if exists "Authenticated users can update recruitment media" on storage.objects;
drop policy if exists "Authenticated users can delete recruitment media" on storage.objects;

create policy "nexus_owner_view_recruitment_media"
  on storage.objects for select to authenticated
  using (bucket_id = 'recruitment-media' and public.is_nexus_owner());
create policy "nexus_owner_upload_recruitment_media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recruitment-media' and public.is_nexus_owner());
create policy "nexus_owner_update_recruitment_media"
  on storage.objects for update to authenticated
  using (bucket_id = 'recruitment-media' and public.is_nexus_owner())
  with check (bucket_id = 'recruitment-media' and public.is_nexus_owner());
create policy "nexus_owner_delete_recruitment_media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'recruitment-media' and public.is_nexus_owner());

update storage.buckets
set public = false,
    file_size_limit = 15728640,
    allowed_mime_types = array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png'
    ]::text[]
where id = 'recruitment-media';
