# Recruitment HUB — Tenant and CV Persistence Acceptance Plan

Status: review-only. This plan is for a disposable Supabase development branch, never production.

## Required migration order

1. Confirm the branch starts from the latest production migration state.
2. Apply `20261218020000_multi_tenant_recruitment_foundation.sql`.
3. Apply `20261218030000_cv_extraction_persistence_contract.sql`.
4. Apply `20261218040000_candidate_profile_human_review.sql`.
5. Run the checks below with synthetic users, organizations, candidates, and CV payloads only.
6. Reset/delete the disposable branch after evidence is captured. Do not merge the database branch into production from this checklist.

## Synthetic identities

Create:
- Platform owner (Nexus owner).
- Organization A recruiter.
- Organization A viewer.
- Organization B recruiter.

Create two active employer organizations and one suspended organization. Add users to memberships using the intended admin/bootstrap process.

Create synthetic candidate fixtures:
- Shared + consented.
- Shared + unknown consent.
- Organization-only, owned by A.
- Organization-only, owned by B.
- Platform-only.
- Shared + consent withdrawn.

## Tenant isolation assertions

- A recruiter can read the shared/consented candidate and A-owned organization-only candidate.
- A recruiter cannot read B-owned organization-only, platform-only, shared/unknown, or shared/withdrawn candidates.
- B recruiter cannot read A-owned organization-only candidates.
- An active organization member can read job positions only for organizations where they have active membership.
- A viewer can read jobs and submissions but cannot create or update jobs or submissions.
- Recruiter A cannot insert a job under organization B by changing `organization_id`.
- A job-position foreign key cannot pair a job from organization A with a submission for organization B.
- Suspended organizations are omitted from `get_my_recruitment_organizations()` and cannot receive new jobs or submissions.

## Consent and submission assertions

- Recruiter A can submit a shared/consented candidate to A.
- Recruiter A cannot submit shared/unknown or shared/withdrawn candidates.
- Recruiter B cannot submit an A-owned organization-only candidate.
- Every non-platform submission must have `submitted_by = auth.uid()`.
- Platform-owner status must not bypass candidate sharing consent when creating an organization submission.
- A second active submission for the same candidate/job/organization is rejected.
- A second active no-job submission for the same candidate/organization is rejected.
- A new submission is allowed after the previous matching submission is rejected or withdrawn.
- Organization members cannot change a submission's organization, candidate, job, submitter, or original submission timestamp after creation.

## CV persistence assertions

Use synthetic callback payloads only:
- Valid candidate with evidence for every populated field.
- Missing full name.
- Missing phone.
- Invalid email.
- Missing raw text.
- Low-confidence evidence.
- Possible duplicate by email.
- Possible duplicate by normalized phone.
- Repeated identical completion callback.

Expected:
- Valid extraction creates one candidate, one profile, one private document reference, and a completed/parsed intake record.
- Missing name and possible duplicates create no candidate; the intake record becomes `needs_review`.
- Missing phone does not block candidate creation.
- Invalid/missing evidence and low confidence force review.
- Repeated completion does not create duplicate candidate/profile/document rows.
- `recruitment_documents.url` remains NULL; canonical file identity is only `storage_bucket` + `storage_path`.
- The persistence RPC is executable by `service_role`, not `anon` or `authenticated`.
- Callback without the shared secret is rejected; callback with the secret cannot read or choose arbitrary Storage credentials.
- A failed parser job can be dispatched again; a parsed/processing job cannot be dispatched again through the public dispatcher.

## UI acceptance assertions

- Jobs Catalog loads organizations through `get_my_recruitment_organizations()`.
- Switching organization changes the job list; a stale list from the previous organization is never shown.
- Platform admin, owner, admin, and recruiter can create/pause jobs in an active organization.
- Viewer sees the job catalog but no create/pause controls.
- CV Intake retry is shown only for `uploaded` and `failed` jobs.
- CV evidence panel shows extracted values, source excerpt, page, confidence, review flags, and duplicate candidate reference.
- Recruiter can create a company submission only for an approved profile with valid sharing authorization; viewer cannot submit.
- Duplicate active candidate/job submissions are surfaced as a database conflict; rejected/withdrawn submissions may be resubmitted.
- Candidate Matching stores the transparent keyword-overlap score and matched/missing terms as submission evidence.
- CV viewer rejects users without active membership, suspended organizations, candidates without sharing authorization, and candidates without an active submission.
- CV viewer returns only a 120-second signed URL from the private `recruitment-media` bucket; it never returns a service-role credential or public URL.
- Retry dispatch does not upload a second copy of the original file.
- Omega handoff remains a separate action; parsing alone never creates an Omega staff record or activates an employee.

## Release gate

Do not apply either pending migration to production, deploy the callback, deploy the updated dispatcher, or merge PR #1 until:
- This plan passes in a disposable database branch.
- Current-head CI passes.
- n8n parser flow passes synthetic acceptance cases.
- Supabase Security Advisor findings affecting recruitment are reviewed.
- Omega approval and staff-activation behavior is rechecked end-to-end.

## Human profile review and consent assertions

- A non-owner authenticated user cannot approve or flag an extracted profile.
- Nexus owner can approve only a candidate with a profile, nonblank name, and an existing private source CV object.
- Approval writes reviewer identity/time, marks the profile approved, and moves associated parsed/review jobs to the reviewed/parsed state.
- A review decision outside `approved` or `needs_review`, including NULL, is rejected.
- Candidate consent changes require an authenticated Nexus owner, a valid status, a source reference, and an evidence note.
- Every consent transition writes an immutable audit event with previous/new status, source, note, actor, and timestamp.
- Consent withdrawal removes shared-pool visibility; a later company query must not return that candidate.
- Only Nexus owners can read consent audit events; authenticated clients cannot insert/update/delete audit rows directly.
- Candidate Matching only lists shared/consented and same-organization owned candidates; platform-only and unknown/withdrawn candidates are excluded.
- Matching score is explicitly keyword overlap, not semantic AI ranking; matched/missing terms and source evidence are displayed for human assessment.
