-- Human review gate for extracted candidate profiles.
-- This migration is feature-branch only until the parser and RLS release gates pass.

alter table public.recruitment_profiles
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text;

create or replace function public.review_recruitment_candidate_profile(
  p_candidate_id uuid,
  p_decision text,
  p_review_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate public.recruitment_candidates%rowtype;
  v_profile public.recruitment_profiles%rowtype;
  v_notes text := nullif(left(btrim(coalesce(p_review_notes, '')), 2_000), '');
  v_job_status text;
begin
  if auth.uid() is null or not coalesce(public.is_nexus_owner(), false) then
    raise exception 'Nexus owner authorization is required for profile review'
      using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('approved', 'needs_review') then
    raise exception 'Unsupported profile review decision'
      using errcode = '22023';
  end if;

  select *
    into v_candidate
    from public.recruitment_candidates
   where id = p_candidate_id;

  if not found then
    raise exception 'Candidate not found'
      using errcode = 'P0002';
  end if;

  if nullif(btrim(v_candidate.full_name), '') is null then
    raise exception 'A candidate name is required before profile approval'
      using errcode = '22023';
  end if;

  select *
    into v_profile
    from public.recruitment_profiles
   where candidate_id = p_candidate_id
   for update;

  if not found then
    raise exception 'Extracted candidate profile not found'
      using errcode = 'P0002';
  end if;

  if p_decision = 'approved' and not exists (
    select 1
    from public.recruitment_documents d
    where d.candidate_id = p_candidate_id
      and d.type = 'cv'
      and d.storage_bucket = 'recruitment-media'
      and nullif(d.storage_path, '') is not null
      and exists (
        select 1
        from storage.objects o
        where o.bucket_id = d.storage_bucket
          and o.name = d.storage_path
      )
  ) then
    raise exception 'A private source CV must exist before profile approval'
      using errcode = '22023';
  end if;

  update public.recruitment_profiles
     set review_status = p_decision,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_notes = v_notes
   where candidate_id = p_candidate_id;

  v_job_status := case when p_decision = 'approved' then 'parsed' else 'needs_review' end;

  update public.recruitment_cv_ingestion_jobs
     set status = v_job_status,
         error_message = case when p_decision = 'approved' then null else coalesce(v_notes, 'Flagged for human review.') end,
         extracted_data = jsonb_set(
           coalesce(extracted_data, '{}'::jsonb),
           '{_review}',
           coalesce(extracted_data->'_review', '{}'::jsonb)
             || jsonb_build_object(
               'profile_review_status', p_decision,
               'reviewed_at', now(),
               'reviewed_by', auth.uid()
             ),
           true
         )
   where candidate_id = p_candidate_id
     and status in ('parsed', 'needs_review');

  return jsonb_build_object(
    'ok', true,
    'candidate_id', p_candidate_id,
    'review_status', p_decision,
    'reviewed_at', now()
  );
end;
$$;

revoke all on function public.review_recruitment_candidate_profile(uuid, text, text)
  from public, anon;
grant execute on function public.review_recruitment_candidate_profile(uuid, text, text)
  to authenticated;

-- Consent changes are auditable; a boolean-like flag alone is not sufficient evidence.
alter table public.recruitment_candidates
  add column if not exists sharing_consent_recorded_at timestamptz,
  add column if not exists sharing_consent_recorded_by uuid references auth.users(id) on delete set null,
  add column if not exists sharing_consent_source text,
  add column if not exists sharing_consent_note text;

create table if not exists public.recruitment_candidate_consent_events (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.recruitment_candidates(id) on delete cascade,
  previous_status text not null check (previous_status in ('unknown', 'pending', 'consented', 'withdrawn')),
  new_status text not null check (new_status in ('unknown', 'pending', 'consented', 'withdrawn')),
  source text not null,
  note text not null,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now()
);

create index if not exists recruitment_candidate_consent_events_candidate_idx
  on public.recruitment_candidate_consent_events(candidate_id, recorded_at desc);

alter table public.recruitment_candidate_consent_events enable row level security;
revoke all on public.recruitment_candidate_consent_events from public, anon, authenticated;
grant select on public.recruitment_candidate_consent_events to authenticated;

drop policy if exists recruitment_candidate_consent_events_owner_select on public.recruitment_candidate_consent_events;
create policy recruitment_candidate_consent_events_owner_select
on public.recruitment_candidate_consent_events for select to authenticated
using (public.is_nexus_owner());

create or replace function public.record_recruitment_candidate_consent(
  p_candidate_id uuid,
  p_new_status text,
  p_source text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_status text;
  v_source text := nullif(left(btrim(coalesce(p_source, '')), 160), '');
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 2_000), '');
  v_visibility text;
begin
  if auth.uid() is null or not coalesce(public.is_nexus_owner(), false) then
    raise exception 'Nexus owner authorization is required to record candidate consent'
      using errcode = '42501';
  end if;

  if p_new_status is null or p_new_status not in ('unknown', 'pending', 'consented', 'withdrawn') then
    raise exception 'Unsupported candidate consent status'
      using errcode = '22023';
  end if;

  if v_source is null or v_note is null then
    raise exception 'Consent source and evidence note are required'
      using errcode = '22023';
  end if;

  select sharing_consent_status, pool_visibility
    into v_previous_status, v_visibility
    from public.recruitment_candidates
   where id = p_candidate_id
   for update;

  if not found then
    raise exception 'Candidate not found'
      using errcode = 'P0002';
  end if;

  update public.recruitment_candidates
     set sharing_consent_status = p_new_status,
         pool_visibility = case
           when p_new_status = 'consented' and v_visibility = 'platform_only' then 'shared'
           when p_new_status = 'withdrawn' and v_visibility = 'shared' then 'platform_only'
           else v_visibility
         end,
         sharing_consent_recorded_at = now(),
         sharing_consent_recorded_by = auth.uid(),
         sharing_consent_source = v_source,
         sharing_consent_note = v_note
   where id = p_candidate_id;

  insert into public.recruitment_candidate_consent_events (
    candidate_id, previous_status, new_status, source, note, recorded_by
  ) values (
    p_candidate_id, v_previous_status, p_new_status, v_source, v_note, auth.uid()
  );

  return jsonb_build_object(
    'ok', true,
    'candidate_id', p_candidate_id,
    'previous_status', v_previous_status,
    'new_status', p_new_status,
    'recorded_at', now()
  );
end;
$$;

revoke all on function public.record_recruitment_candidate_consent(uuid, text, text, text)
  from public, anon;
grant execute on function public.record_recruitment_candidate_consent(uuid, text, text, text)
  to authenticated;
