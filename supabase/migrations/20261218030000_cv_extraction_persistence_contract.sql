-- CV extraction persistence contract v1.
-- This migration is intentionally committed to the feature branch only.
-- Do not apply to production until the parser contract and RLS review are approved.

alter table public.recruitment_candidates
  alter column phone drop not null;

alter table public.recruitment_profiles
  add column if not exists "current_role" text,
  add column if not exists target_role text,
  add column if not exists structured_data jsonb not null default '{}'::jsonb,
  add column if not exists field_evidence jsonb not null default '{}'::jsonb,
  add column if not exists extraction_version text,
  add column if not exists review_status text not null default 'pending';

alter table public.recruitment_profiles
  drop constraint if exists recruitment_profiles_review_status_check;

alter table public.recruitment_profiles
  add constraint recruitment_profiles_review_status_check
  check (review_status in ('pending', 'needs_review', 'approved'));

create unique index if not exists uq_recruitment_profiles_candidate_id
  on public.recruitment_profiles(candidate_id);

-- The canonical private object reference is stored in storage_bucket/storage_path.
-- Never place a raw private path or a temporary signed URL in the legacy public-URL field.
alter table public.recruitment_documents
  alter column url drop not null;

alter table public.recruitment_documents
  add column if not exists source_job_id uuid references public.recruitment_cv_ingestion_jobs(id) on delete set null,
  add column if not exists storage_bucket text not null default 'recruitment-media',
  add column if not exists storage_path text;

create unique index if not exists uq_recruitment_documents_source_job_id
  on public.recruitment_documents(source_job_id)
  where source_job_id is not null;

create or replace function public.complete_recruitment_cv_intake(
  p_job_id uuid,
  p_extraction jsonb,
  p_review_reasons text[] default '{}'::text[]
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_job public.recruitment_cv_ingestion_jobs%rowtype;
  v_candidate_id uuid;
  v_duplicate_candidate_id uuid;
  v_full_name text;
  v_email text;
  v_phone text;
  v_review_reasons text[] := coalesce(p_review_reasons, '{}'::text[]);
  v_review_status text;
  v_job_status text;
  v_years_experience integer;
  v_skills text[];
begin
  select *
    into v_job
    from public.recruitment_cv_ingestion_jobs
   where id = p_job_id
   for update;

  if not found then
    raise exception 'CV intake job not found' using errcode = 'P0002';
  end if;

  if v_job.status in ('parsed', 'needs_review') then
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'candidate_created', v_job.candidate_id is not null,
      'candidate_id', v_job.candidate_id,
      'status', v_job.status
    );
  end if;

  if v_job.status not in ('queued', 'processing') then
    raise exception 'CV intake job is not in a completable state: %', v_job.status
      using errcode = '55000';
  end if;

  if jsonb_typeof(p_extraction) is distinct from 'object'
     or jsonb_typeof(p_extraction->'candidate') is distinct from 'object' then
    raise exception 'Extraction payload must contain a candidate object'
      using errcode = '22023';
  end if;

  v_full_name := nullif(btrim(p_extraction #>> '{candidate,full_name}'), '');
  v_email := nullif(lower(btrim(p_extraction #>> '{candidate,email}')), '');
  v_phone := nullif(btrim(p_extraction #>> '{candidate,phone}'), '');

  if v_full_name is null then
    if not ('missing_full_name' = any(v_review_reasons)) then
      v_review_reasons := array_append(v_review_reasons, 'missing_full_name');
    end if;

    update public.recruitment_cv_ingestion_jobs
       set status = 'needs_review',
           extracted_data = p_extraction || jsonb_build_object(
             '_review', jsonb_build_object('reasons', to_jsonb(v_review_reasons))
           ),
           error_message = 'Candidate name was not found; manual review required.'
     where id = p_job_id;

    return jsonb_build_object(
      'ok', true,
      'candidate_created', false,
      'status', 'needs_review',
      'reason', 'missing_full_name'
    );
  end if;

  if v_email is not null then
    select id
      into v_duplicate_candidate_id
      from public.recruitment_candidates
     where lower(email) = v_email
     limit 1;
  end if;

  if v_duplicate_candidate_id is null and v_phone is not null then
    select id
      into v_duplicate_candidate_id
      from public.recruitment_candidates
     where regexp_replace(coalesce(phone, ''), '[^0-9+]', '', 'g')
         = regexp_replace(v_phone, '[^0-9+]', '', 'g')
     limit 1;
  end if;

  if v_duplicate_candidate_id is not null then
    v_review_reasons := array_append(v_review_reasons, 'possible_duplicate');
    update public.recruitment_cv_ingestion_jobs
       set status = 'needs_review',
           extracted_data = p_extraction || jsonb_build_object(
             '_review',
             jsonb_build_object(
               'reasons', to_jsonb(v_review_reasons),
               'possible_duplicate_candidate_id', v_duplicate_candidate_id
             )
           ),
           error_message = 'Possible duplicate candidate; manual review required.'
     where id = p_job_id;

    return jsonb_build_object(
      'ok', true,
      'candidate_created', false,
      'status', 'needs_review',
      'reason', 'possible_duplicate',
      'possible_duplicate_candidate_id', v_duplicate_candidate_id
    );
  end if;

  if coalesce(p_extraction #>> '{candidate,years_experience}', '') ~ '^[0-9]{1,2}$' then
    v_years_experience := (p_extraction #>> '{candidate,years_experience}')::integer;
  else
    v_years_experience := null;
  end if;

  select coalesce(array_agg(skill), '{}'::text[])
    into v_skills
    from jsonb_array_elements_text(
      case
        when jsonb_typeof(p_extraction #> '{candidate,skills}') = 'array'
          then p_extraction #> '{candidate,skills}'
        else '[]'::jsonb
      end
    ) as skills(skill);

  v_review_status := case when cardinality(v_review_reasons) > 0
                           then 'needs_review' else 'pending' end;
  v_job_status := case when cardinality(v_review_reasons) > 0
                        then 'needs_review' else 'parsed' end;

  insert into public.recruitment_candidates (
    full_name, phone, email, source, status, summary
  ) values (
    v_full_name,
    v_phone,
    v_email,
    'cv_upload',
    'screening',
    nullif(p_extraction #>> '{candidate,summary}', '')
  )
  returning id into v_candidate_id;

  insert into public.recruitment_profiles (
    candidate_id,
    years_experience,
    skills,
    education,
    last_company,
    raw_text,
    ai_summary,
    "current_role",
    target_role,
    structured_data,
    field_evidence,
    extraction_version,
    review_status
  ) values (
    v_candidate_id,
    v_years_experience,
    v_skills,
    nullif(p_extraction #>> '{candidate,education}', ''),
    nullif(p_extraction #>> '{candidate,last_company}', ''),
    nullif(p_extraction->>'raw_text', ''),
    nullif(p_extraction #>> '{candidate,summary}', ''),
    nullif(p_extraction #>> '{candidate,current_role}', ''),
    nullif(p_extraction #>> '{candidate,target_role}', ''),
    coalesce(p_extraction->'candidate', '{}'::jsonb),
    coalesce(p_extraction->'field_evidence', '{}'::jsonb),
    nullif(p_extraction->>'extraction_version', ''),
    v_review_status
  );

  insert into public.recruitment_documents (
    candidate_id, name, type, url, source_job_id, storage_bucket, storage_path
  ) values (
    v_candidate_id,
    v_job.original_filename,
    'cv',
    null,
    p_job_id,
    'recruitment-media',
    v_job.storage_path
  );

  update public.recruitment_cv_ingestion_jobs
     set status = v_job_status,
         candidate_id = v_candidate_id,
         extracted_data = p_extraction,
         error_message = case when v_job_status = 'needs_review'
                              then array_to_string(v_review_reasons, ', ')
                              else null end
   where id = p_job_id;

  return jsonb_build_object(
    'ok', true,
    'candidate_created', true,
    'candidate_id', v_candidate_id,
    'status', v_job_status,
    'review_reasons', to_jsonb(v_review_reasons)
  );
end;
$$;

revoke all on function public.complete_recruitment_cv_intake(uuid, jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.complete_recruitment_cv_intake(uuid, jsonb, text[])
  to service_role;
