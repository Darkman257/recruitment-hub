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
