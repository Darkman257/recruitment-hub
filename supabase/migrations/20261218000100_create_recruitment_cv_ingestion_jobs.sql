create table if not exists public.recruitment_cv_ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  original_filename text not null,
  storage_path text not null unique,
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 15728640),
  status text not null default 'uploaded'
    check (status in ('uploaded', 'queued', 'processing', 'parsed', 'needs_review', 'failed')),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  candidate_id uuid references public.recruitment_candidates(id) on delete set null,
  extracted_data jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recruitment_cv_jobs_status_created
  on public.recruitment_cv_ingestion_jobs (status, created_at desc);
create index if not exists idx_recruitment_cv_jobs_uploaded_by
  on public.recruitment_cv_ingestion_jobs (uploaded_by, created_at desc);

alter table public.recruitment_cv_ingestion_jobs enable row level security;

drop policy if exists "nexus_owner_select_recruitment_cv_jobs" on public.recruitment_cv_ingestion_jobs;
drop policy if exists "nexus_owner_insert_recruitment_cv_jobs" on public.recruitment_cv_ingestion_jobs;
drop policy if exists "nexus_owner_update_recruitment_cv_jobs" on public.recruitment_cv_ingestion_jobs;
drop policy if exists "nexus_owner_delete_recruitment_cv_jobs" on public.recruitment_cv_ingestion_jobs;

create policy "nexus_owner_select_recruitment_cv_jobs"
  on public.recruitment_cv_ingestion_jobs for select to authenticated
  using (public.is_nexus_owner());
create policy "nexus_owner_insert_recruitment_cv_jobs"
  on public.recruitment_cv_ingestion_jobs for insert to authenticated
  with check (public.is_nexus_owner() and uploaded_by = (select auth.uid()));
create policy "nexus_owner_update_recruitment_cv_jobs"
  on public.recruitment_cv_ingestion_jobs for update to authenticated
  using (public.is_nexus_owner())
  with check (public.is_nexus_owner());
create policy "nexus_owner_delete_recruitment_cv_jobs"
  on public.recruitment_cv_ingestion_jobs for delete to authenticated
  using (public.is_nexus_owner());

drop trigger if exists tr_recruitment_cv_jobs_updated_at on public.recruitment_cv_ingestion_jobs;
create trigger tr_recruitment_cv_jobs_updated_at
  before update on public.recruitment_cv_ingestion_jobs
  for each row execute function public.set_recruitment_updated_at();

revoke all on table public.recruitment_cv_ingestion_jobs from anon;
grant select, insert, update, delete on table public.recruitment_cv_ingestion_jobs to authenticated;
