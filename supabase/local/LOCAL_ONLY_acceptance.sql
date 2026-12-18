\set ON_ERROR_STOP on
begin;

-- Synthetic tenant fixtures only.
insert into public.recruitment_organizations (id, name, slug, organization_type, status)
values
  ('11111111-1111-4111-8111-111111111111', 'Test Employer A', 'test-employer-a', 'employer', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'Test Employer B', 'test-employer-b', 'employer', 'active'),
  ('33333333-3333-4333-8333-333333333333', 'Test Suspended C', 'test-suspended-c', 'employer', 'suspended');

insert into public.recruitment_organization_memberships (organization_id, user_id, role, status)
values
  ('11111111-1111-4111-8111-111111111111', '20000000-0000-4000-8000-000000000002', 'recruiter', 'active'),
  ('11111111-1111-4111-8111-111111111111', '30000000-0000-4000-8000-000000000003', 'viewer', 'active'),
  ('22222222-2222-4222-8222-222222222222', '40000000-0000-4000-8000-000000000004', 'recruiter', 'active'),
  ('33333333-3333-4333-8333-333333333333', '40000000-0000-4000-8000-000000000004', 'recruiter', 'active');

insert into public.recruitment_job_positions (id, title, department, status, requirements, organization_id)
values
  ('60000000-0000-4000-8000-000000000001', 'Test Engineer A', 'Engineering', 'open', 'civil engineer', '11111111-1111-4111-8111-111111111111'),
  ('60000000-0000-4000-8000-000000000002', 'Test Engineer B', 'Engineering', 'open', 'mechanical engineer', '22222222-2222-4222-8222-222222222222');

insert into public.recruitment_candidates
  (id, full_name, source, status, pool_visibility, sharing_consent_status, pool_owner_organization_id)
values
  ('50000000-0000-4000-8000-000000000001', 'Synthetic Shared Consented', 'cv_upload', 'screening', 'shared', 'consented', null),
  ('50000000-0000-4000-8000-000000000002', 'Synthetic Shared Unknown', 'cv_upload', 'screening', 'shared', 'unknown', null),
  ('50000000-0000-4000-8000-000000000003', 'Synthetic Org A Only', 'cv_upload', 'screening', 'organization_only', 'unknown', '11111111-1111-4111-8111-111111111111'),
  ('50000000-0000-4000-8000-000000000004', 'Synthetic Org B Only', 'cv_upload', 'screening', 'organization_only', 'unknown', '22222222-2222-4222-8222-222222222222'),
  ('50000000-0000-4000-8000-000000000005', 'Synthetic Platform Only', 'cv_upload', 'screening', 'platform_only', 'unknown', null),
  ('50000000-0000-4000-8000-000000000006', 'Synthetic Shared Withdrawn', 'cv_upload', 'screening', 'shared', 'withdrawn', null),
  ('50000000-0000-4000-8000-000000000007', 'Synthetic Review Candidate', 'cv_upload', 'screening', 'platform_only', 'unknown', null);

insert into public.recruitment_profiles (candidate_id, years_experience, skills, review_status)
values
  ('50000000-0000-4000-8000-000000000001', 5, array['civil engineering'], 'pending'),
  ('50000000-0000-4000-8000-000000000007', 3, array['site supervision'], 'pending');

insert into storage.objects (bucket_id, name)
values ('recruitment-media', 'synthetic/review-candidate.pdf');

insert into public.recruitment_documents
  (candidate_id, name, type, url, storage_bucket, storage_path)
values
  ('50000000-0000-4000-8000-000000000007', 'synthetic-review-cv.pdf', 'cv', null, 'recruitment-media', 'synthetic/review-candidate.pdf');

-- A recruiter sees shared/consented and only their own organization's private candidates.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000002","app_metadata":{}}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.recruitment_candidates;
  if n <> 2 then raise exception 'Recruiter A candidate visibility expected 2, got %', n; end if;
  if exists (select 1 from public.recruitment_candidates where id in (
    '50000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000004',
    '50000000-0000-4000-8000-000000000005',
    '50000000-0000-4000-8000-000000000006'
  )) then raise exception 'Recruiter A can see a forbidden candidate'; end if;
  select count(*) into n from public.recruitment_job_positions;
  if n <> 1 then raise exception 'Recruiter A job visibility expected 1, got %', n; end if;
  select count(*) into n from public.get_my_recruitment_organizations();
  if n <> 1 then raise exception 'Recruiter A organization list expected 1, got %', n; end if;
end $$;

-- Recruiter A can submit an approved-to-share candidate to its own job.
insert into public.recruitment_candidate_submissions
  (id, organization_id, candidate_id, job_position_id, submitted_by)
values
  ('70000000-0000-4000-8000-000000000001',
   '11111111-1111-4111-8111-111111111111',
   '50000000-0000-4000-8000-000000000001',
   '60000000-0000-4000-8000-000000000001',
   auth.uid());

-- Active duplicate is rejected.
do $$
begin
  begin
    insert into public.recruitment_candidate_submissions
      (id, organization_id, candidate_id, job_position_id, submitted_by)
    values
      ('70000000-0000-4000-8000-000000000002',
       '11111111-1111-4111-8111-111111111111',
       '50000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       auth.uid());
    raise exception 'Duplicate active submission unexpectedly succeeded';
  exception when unique_violation then
    null;
  end;
  -- Organization B job cannot be paired with an Organization A submission.
  begin
    insert into public.recruitment_candidate_submissions
      (id, organization_id, candidate_id, job_position_id, submitted_by)
    values
      ('70000000-0000-4000-8000-000000000003',
       '11111111-1111-4111-8111-111111111111',
       '50000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000002',
       auth.uid());
    raise exception 'Cross-tenant job pairing unexpectedly succeeded';
  exception when foreign_key_violation then
    null;
  end;
  -- Candidate owned by A cannot be submitted to B by changing the tenant.
  begin
    insert into public.recruitment_candidate_submissions
      (id, organization_id, candidate_id, submitted_by)
    values
      ('70000000-0000-4000-8000-000000000004',
       '22222222-2222-4222-8222-222222222222',
       '50000000-0000-4000-8000-000000000003',
       auth.uid());
    raise exception 'Cross-tenant candidate submission unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  -- Tenant identity cannot be changed after creation.
  begin
    update public.recruitment_candidate_submissions
       set organization_id = '22222222-2222-4222-8222-222222222222'
     where id = '70000000-0000-4000-8000-000000000001';
    raise exception 'Submission tenant mutation unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  -- Rejected submissions may be resubmitted.
  update public.recruitment_candidate_submissions
     set status = 'rejected'
   where id = '70000000-0000-4000-8000-000000000001';
  insert into public.recruitment_candidate_submissions
    (id, organization_id, candidate_id, job_position_id, submitted_by)
  values
    ('70000000-0000-4000-8000-000000000005',
     '11111111-1111-4111-8111-111111111111',
     '50000000-0000-4000-8000-000000000001',
     '60000000-0000-4000-8000-000000000001',
     auth.uid());
end $$;
reset role;

-- Viewer can read but cannot create a job or a submission.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000003","app_metadata":{}}', true);
do $$
begin
  if (select count(*) from public.recruitment_job_positions) <> 1 then
    raise exception 'Viewer should read only its own organization jobs';
  end if;
  begin
    insert into public.recruitment_job_positions (title, organization_id)
    values ('Forbidden Viewer Job', '11111111-1111-4111-8111-111111111111');
    raise exception 'Viewer job insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.recruitment_candidate_submissions
      (organization_id, candidate_id, submitted_by)
    values (
      '11111111-1111-4111-8111-111111111111',
      '50000000-0000-4000-8000-000000000001',
      auth.uid()
    );
    raise exception 'Viewer submission insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- B sees shared/consented and B-owned candidates, never A-owned candidates.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000004","app_metadata":{}}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.recruitment_candidates;
  if n <> 2 then raise exception 'Recruiter B candidate visibility expected 2, got %', n; end if;
  if exists (select 1 from public.recruitment_candidates where id = '50000000-0000-4000-8000-000000000003') then
    raise exception 'Recruiter B can see A-owned candidate';
  end if;
  if (select count(*) from public.recruitment_job_positions) <> 1 then
    raise exception 'Recruiter B can see jobs outside its active organization';
  end if;
  if (select count(*) from public.get_my_recruitment_organizations()) <> 1 then
    raise exception 'Suspended organization leaked into organization selector';
  end if;
  if (select count(*) from public.recruitment_candidate_submissions) <> 0 then
    raise exception 'Recruiter B can see A submissions';
  end if;
end $$;
reset role;

-- Only the Nexus owner can review profiles or record consent.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000002","app_metadata":{}}', true);
do $$
begin
  begin
    perform public.review_recruitment_candidate_profile(
      '50000000-0000-4000-8000-000000000007', 'approved', 'should be denied'
    );
    raise exception 'Non-owner profile approval unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  if (select count(*) from public.recruitment_candidate_consent_events) <> 0 then
    raise exception 'Non-owner can read consent audit events';
  end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"role":"nexus_owner"}}', true);
do $$
declare r jsonb;
begin
  r := public.review_recruitment_candidate_profile(
    '50000000-0000-4000-8000-000000000007', 'approved', 'Synthetic CV object exists'
  );
  if r ->> 'review_status' <> 'approved' then
    raise exception 'Profile approval did not return approved';
  end if;
  r := public.record_recruitment_candidate_consent(
    '50000000-0000-4000-8000-000000000005', 'consented', 'synthetic_test', 'Synthetic consent evidence'
  );
  if r ->> 'new_status' <> 'consented' then raise exception 'Consent transition to consented failed'; end if;
  r := public.record_recruitment_candidate_consent(
    '50000000-0000-4000-8000-000000000005', 'withdrawn', 'synthetic_test', 'Synthetic withdrawal evidence'
  );
  if r ->> 'new_status' <> 'withdrawn' then raise exception 'Consent withdrawal failed'; end if;
  if (select count(*) from public.recruitment_candidate_consent_events
      where candidate_id = '50000000-0000-4000-8000-000000000005') <> 2 then
    raise exception 'Consent audit events were not written twice';
  end if;
  if (select pool_visibility from public.recruitment_candidates
      where id = '50000000-0000-4000-8000-000000000005') <> 'platform_only' then
    raise exception 'Withdrawn candidate remained in shared pool';
  end if;
end $$;
reset role;

-- RPC privilege contract for CV persistence.
do $$
begin
  if not has_function_privilege('service_role',
      'public.complete_recruitment_cv_intake(uuid,jsonb,text[])', 'EXECUTE') then
    raise exception 'service_role cannot execute CV persistence RPC';
  end if;
  if has_function_privilege('authenticated',
      'public.complete_recruitment_cv_intake(uuid,jsonb,text[])', 'EXECUTE') then
    raise exception 'authenticated can execute CV persistence RPC';
  end if;
  if has_function_privilege('anon',
      'public.complete_recruitment_cv_intake(uuid,jsonb,text[])', 'EXECUTE') then
    raise exception 'anon can execute CV persistence RPC';
  end if;
end $$;

rollback;
\echo 'PASS: tenant isolation, viewer restrictions, submission constraints, immutable tenant identity, resubmission, profile review, consent audit, and CV RPC grants.'
