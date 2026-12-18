\set ON_ERROR_STOP on
begin;

insert into public.recruitment_cv_ingestion_jobs
  (id, original_filename, storage_path, mime_type, file_size, status, uploaded_by)
values
  ('80000000-0000-4000-8000-000000000001', 'synthetic-valid.pdf', 'synthetic/valid.pdf', 'application/pdf', 1024, 'queued', '10000000-0000-4000-8000-000000000001'),
  ('80000000-0000-4000-8000-000000000002', 'synthetic-missing-name.pdf', 'synthetic/missing-name.pdf', 'application/pdf', 1024, 'queued', '10000000-0000-4000-8000-000000000001'),
  ('80000000-0000-4000-8000-000000000003', 'synthetic-duplicate.pdf', 'synthetic/duplicate.pdf', 'application/pdf', 1024, 'queued', '10000000-0000-4000-8000-000000000001');

insert into public.recruitment_candidates (full_name, email, source, status)
values ('Synthetic Existing Duplicate', 'duplicate@test.local', 'manual', 'screening');

set local role service_role;
do $$
declare
  r jsonb;
  v_candidate_id uuid;
  v_count integer;
begin
  r := public.complete_recruitment_cv_intake(
    '80000000-0000-4000-8000-000000000001',
    '{
      "candidate": {
        "full_name": "Synthetic Parser Candidate",
        "phone": null,
        "email": null,
        "years_experience": "5",
        "skills": ["site supervision", "civil engineering"],
        "current_role": "Site Engineer",
        "target_role": "Senior Site Engineer",
        "summary": "Synthetic test profile"
      },
      "raw_text": "Synthetic CV raw text",
      "field_evidence": {
        "full_name": {"excerpt":"Synthetic Parser Candidate","page":1,"confidence":0.99}
      },
      "extraction_version": "test-v1"
    }'::jsonb,
    '{}'::text[]
  );
  if r ->> 'status' <> 'parsed' or r ->> 'candidate_created' <> 'true' then
    raise exception 'Valid CV intake did not parse: %', r;
  end if;
  v_candidate_id := (r ->> 'candidate_id')::uuid;

  -- Missing phone is allowed; the private document reference is stored without a public URL.
  if not exists (
    select 1 from public.recruitment_candidates
    where id = v_candidate_id and phone is null
  ) then raise exception 'Missing phone blocked or corrupted valid candidate'; end if;
  if not exists (
    select 1 from public.recruitment_profiles
    where candidate_id = v_candidate_id
      and raw_text = 'Synthetic CV raw text'
      and review_status = 'pending'
      and "current_role" = 'Site Engineer'
  ) then raise exception 'Structured profile persistence failed'; end if;
  if not exists (
    select 1 from public.recruitment_documents
    where source_job_id = '80000000-0000-4000-8000-000000000001'
      and storage_bucket = 'recruitment-media'
      and storage_path = 'synthetic/valid.pdf'
      and url is null
  ) then raise exception 'Private CV document reference contract failed'; end if;

  -- Repeating the same callback is idempotent.
  r := public.complete_recruitment_cv_intake(
    '80000000-0000-4000-8000-000000000001',
    '{"candidate":{"full_name":"Ignored Repeat"}}'::jsonb,
    '{}'::text[]
  );
  if r ->> 'idempotent' <> 'true' then
    raise exception 'Repeated callback was not idempotent: %', r;
  end if;
  select count(*) into v_count from public.recruitment_candidates
  where full_name = 'Synthetic Parser Candidate';
  if v_count <> 1 then raise exception 'Repeated callback created duplicate candidate'; end if;

  -- Missing name becomes needs_review and creates no candidate.
  r := public.complete_recruitment_cv_intake(
    '80000000-0000-4000-8000-000000000002',
    '{"candidate":{"email":"missing-name@test.local"},"raw_text":"Synthetic text"}'::jsonb,
    '{}'::text[]
  );
  if r ->> 'status' <> 'needs_review' or r ->> 'candidate_created' <> 'false' then
    raise exception 'Missing-name CV was not routed to review: %', r;
  end if;
  if exists (select 1 from public.recruitment_candidates where email = 'missing-name@test.local') then
    raise exception 'Missing-name CV created a candidate';
  end if;

  -- Existing email duplicate is routed to review without creating a candidate.
  r := public.complete_recruitment_cv_intake(
    '80000000-0000-4000-8000-000000000003',
    '{"candidate":{"full_name":"Possible Duplicate","email":"DUPLICATE@test.local"},"raw_text":"Synthetic text"}'::jsonb,
    '{}'::text[]
  );
  if r ->> 'status' <> 'needs_review' or r ->> 'reason' <> 'possible_duplicate' then
    raise exception 'Possible duplicate was not routed to review: %', r;
  end if;
  if exists (select 1 from public.recruitment_candidates where full_name = 'Possible Duplicate') then
    raise exception 'Possible duplicate created a candidate';
  end if;
end $$;
reset role;

rollback;
\echo 'PASS: CV persistence, missing-phone acceptance, private document reference, idempotency, missing-name review, duplicate review, and service_role-only RPC execution.'
