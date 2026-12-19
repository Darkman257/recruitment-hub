# Recruitment HUB MVP — Implementation State

Last reviewed: 2026-12-18

## Product contract

Recruitment HUB is the central talent pool and matching workspace. The MVP path is:

1. Upload a batch of CV files.
2. Store originals privately.
3. Extract structured candidate data with evidence/confidence.
4. Search and filter the central candidate pool using job requirements.
5. Review and accept a candidate.
6. Create a company-specific submission and hand it to Omega through the existing controlled onboarding bridge.

Do not rebuild Omega's staff activation engine. Do not insert a person into Omega staff automatically from CV parsing.

## Existing production topology

Recruitment HUB and Omega currently use the same Supabase project/database. This was verified against the connected Supabase project on 2026-12-18.

The following entities are distinct and must not be silently merged:

- `public.recruitment_candidates`: Recruitment HUB's central candidate register (65 rows at review time).
- `public.recruitment_profiles`: structured profile extension for HUB candidates (0 rows at review time).
- `public.recruitment_documents`: candidate document metadata (0 rows at review time).
- `public.applicants`: Omega's existing recruitment/onboarding screen data (95 rows at review time).
- `public.recruitment_onboarding_queue`: controlled Omega handoff queue (1 row at review time).
- `public.recruitment_cv_ingestion_jobs`: newly added secure intake queue for uploaded CVs.

The counts are a dated implementation snapshot, not constants.

## Security work completed

- Recruitment HUB UI is wrapped in Supabase email/password authentication.
- The signed-in user must also pass `public.is_nexus_owner()`; authenticated-but-unauthorized users are blocked.
- Removed anonymous and broad authenticated policies from `public.applicants`; access is now Nexus-owner only.
- Restricted `public.recruitment_profiles` to Nexus owners (service-role ingestion remains possible).
- `recruitment-media` remains private and is now owner-only for read/write/delete.
- Bucket restrictions: 15 MB per file; PDF, DOC, DOCX, JPEG, PNG.
- Added `recruitment_cv_ingestion_jobs` with owner-only RLS, upload metadata, status, extracted JSON placeholder, and optional candidate link.

## Current UI behavior

- New CV Intake page supports multi-file selection and drag/drop.
- Uploads originals into the private `recruitment-media` bucket.
- Writes one ingestion job row per uploaded file.
- Shows the latest 50 intake jobs and their processing state.
- Invokes the deployed `dispatch-cv-intake` Edge Function after each successful upload.
- The Edge Function requires a valid user JWT and Nexus-owner authorization, then forwards only job metadata to the configured n8n webhook; the file remains in private Storage.
- The dispatcher requires server-side secrets `N8N_CV_WEBHOOK_URL` and `N8N_CV_WEBHOOK_SECRET`. These must be configured in Supabase Edge Function secrets and matched by n8n Header Auth before jobs can move to `queued`.
- If the parser webhook is not configured, the file remains `uploaded`; this means it is safely stored, **not** that its CV has been parsed.

## Parser implementation — feature branch only

The parser callback and persistence contract have now been implemented on `feat/recruitment-mvp-foundation`:

- `supabase/migrations/20261218030000_cv_extraction_persistence_contract.sql` allows a missing phone number, adds structured profile fields and field-level evidence, records private Storage object paths, and adds a transactional/idempotent persistence RPC restricted to `service_role`.
- `supabase/functions/complete-cv-intake/index.ts` is a machine-to-machine callback for `processing`, `completed`, and `failed` events. It validates a shared secret, validates and bounds the extraction payload, and calls the persistence RPC.
- `supabase/functions/_shared/cvExtractionContract.ts` validates field values, evidence, and confidence. Low-confidence, missing-evidence, invalid, and incomplete records are sent to human review.
- `supabase/functions/dispatch-cv-intake/index.ts` now generates a five-minute signed URL for the exact private CV object and sends that URL to n8n. It does not send a Storage service credential.
- `docs/CV_PARSER_N8N_CONTRACT_V1.md` defines the n8n node sequence, callback payloads, secret names, and synthetic acceptance tests.
- The CV Intake queue now exposes extracted candidate fields, field evidence excerpts, page numbers, confidence values, review flags, and possible-duplicate references for read-only human review. Manual correction/approval and retry controls are not implemented yet.
- The persistence migration keeps private object identity in `storage_bucket` and `storage_path`; it does not store a raw private path or expiring signed URL in the legacy document `url` field.
- Deno tests cover missing phone, missing name, missing evidence, low confidence, and invalid email.

The extraction callback and persistence migration are **not deployed/applied**. The dispatcher source update is also **not yet deployed**; the currently deployed function remains the previous version until the integration is configured and the new version is explicitly deployed.

## Latest hardening review — 2026-12-18

- Candidate phone is optional in the feature-branch form and the UI treats null phone values safely. The nullable database change remains in the unapplied CV persistence migration, so do not release the frontend independently of its approved schema change.
- Call Center search handles null phones. Candidate status updates and supplemental interview/call-log writes now report partial success accurately instead of implying that already-persisted changes were rolled back.
- Omega handoff payloads use null for missing contact fields and a human-readable target role; they no longer substitute em-dash strings or a position UUID as a job title.
- The pending tenant migration now uses separate unique indexes for submissions with and without a job, avoiding a sentinel-UUID collision. It also blocks tenant/candidate/job identity changes on existing jobs and submissions and excludes suspended organizations from candidate visibility.
- CI passed lint, frontend build, CV contract tests, and Edge Function typechecking at current reviewed commit `6be2c497c4778371f1206c33b782ae186037e23c`. Recheck the PR Actions status whenever the branch receives further changes.

## Company-scoped job catalog and retry controls — 2026-12-18

- Jobs Catalog resolves available active workspaces through `get_my_recruitment_organizations()`.
- Job queries and writes are scoped to the selected organization. Nexus platform admins are recognized separately from tenant roles; viewers can read but do not receive job create/pause controls.
- A status update must return a row before the UI reports success; RLS-filtered no-op updates are surfaced as an error.
- CV Intake supports redispatch of `uploaded` and `failed` jobs without re-uploading the original file.
- The tenant migration requires explicit sharing consent for shared-pool submissions, blocks new jobs/submissions for suspended organizations, and omits suspended organizations from the active workspace RPC.
- `docs/RECRUITMENT_TENANT_RLS_ACCEPTANCE_V1.md` records the synthetic tenant-isolation, consent, callback, idempotency, and UI acceptance plan.

## Candidate matching, profile approval, and consent audit — 2026-12-18

- Added a read-only Candidate Matching workspace with organization/job selectors and transparent keyword-overlap scoring. It displays matched/missing terms, profile review state, and CV evidence excerpts with page/confidence metadata. It is not represented as semantic AI matching.
- Added private source-CV preview using a short-lived signed URL generated for the authenticated Nexus owner.
- Added an audited human approval RPC. A profile can be approved only by a Nexus owner, with an existing candidate profile, nonblank candidate name, and an existing private source CV object. The RPC records reviewer and timestamp and updates associated intake job review state.
- Added candidate sharing-consent source/note metadata and an append-only consent event table. Only Nexus owners can record consent changes or read audit events. Company sharing requires consent; withdrawal removes shared-pool visibility.
- New pending migration: `20261218040000_candidate_profile_human_review.sql`. It depends on the multi-tenant and CV persistence migrations and is not applied in production.
- Current reviewed code commit `a99af6962a6be44d6b61aae6785d86f8958f0c8b` passed Lint, Build, CV extraction contract tests, and Edge Function typechecking (Actions run `50396993098`).

## Company submission and private CV review access — 2026-12-18

- Candidate Matching now creates a company-specific `recruitment_candidate_submissions` row only when the candidate is approved, has valid sharing authorization for that company, and the signed-in user has a submission-capable role. The row stores the transparent keyword-overlap score and matched/missing terms as evidence.
- Duplicate active candidate/job submissions are blocked by the database unique indexes and surfaced to the recruiter; rejected/withdrawn submissions may be resubmitted.
- Added `get-candidate-cv-url` Edge Function source. It requires a valid JWT, active company membership (or Nexus-owner authorization), active organization, candidate sharing authorization, and an active submission. It returns a 120-second signed URL only from the private `recruitment-media` bucket. The function is not deployed.
- CI now typechecks all three Edge Functions. Current reviewed commit `ffecb3306a17e79e8218e32e404598673b10ebcd` passed Lint, Build, CV extraction contract tests, and Edge Function typechecking (Actions run `50397732484`).

## Existing Omega workflow — blocked from reuse

The existing Omega n8n workflow `NEXUS CV Ingestion Pipeline` remains inactive. Its export has known integration problems:

- The Extract From File node is configured as `jsonToBinary`, which converts JSON to binary; it is not the PDF extraction operation.
- It writes legacy fields and directly inserts into Omega's `applicants` table instead of Recruitment HUB's central candidate register.
- Telegram notification references the Telegram trigger even when the webhook trigger is the execution path.
- It has no verified live credentials.

Do not activate this workflow unchanged. PowerShield's public repository also contained exposed credentials; rotate those credentials and remove them from Git history before reusing any PowerShield workflow or credential.

## Next execution steps

1. Finish CI for Deno tests and Edge Function typechecking.
2. Review the SQL migration against a disposable Supabase branch or local database; do not apply it to production yet.
3. Configure the n8n webhook URL and a new random shared secret in Supabase Function Secrets and n8n Header Auth.
4. Build the n8n workflow using a real PDF/DOCX text extractor and OCR fallback; select the LLM/OCR provider and credential in the n8n environment, never in Git.
5. Deploy the callback with platform JWT verification disabled and its in-function shared-secret check enabled; deploy the updated dispatcher with JWT verification enabled.
6. Run synthetic acceptance cases before any real CV upload.
7. Build hybrid candidate search and job matching after extraction quality is measured.
8. Preserve the Omega approval and staff-activation path. Do not create Omega applicants or activate staff directly from parsing.

## Validation boundaries

- Existing production migrations for recruitment security and CV intake are applied; the Multi-Tenant and CV extraction persistence migrations are not applied.
- Production currently has 65 `recruitment_candidates`, 95 `applicants`, 1 job position, 1 onboarding queue row, and no recruitment profiles/documents/CV ingestion jobs at the time of the latest read.
- Existing deployed `dispatch-cv-intake` is active with platform JWT verification enabled.
- No real CV was uploaded or processed.
- No n8n workflow was activated or changed.
- The feature branch PR remains open as Draft and unmerged.
