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

## Parser and matching — not yet complete

The existing Omega n8n workflow `NEXUS CV Ingestion Pipeline` is inactive. Its current export has known integration problems:

- The Extract From File node is configured as `jsonToBinary`, which converts JSON to binary; it is not the PDF extraction operation.
- The workflow writes legacy fields such as `location`, `predicted_title`, `extracted_metrics`, and `cv_raw_text`, while the live `applicants` table and Omega page use a different field contract.
- The workflow writes directly to `applicants`, bypassing the Recruitment HUB central candidate register.
- Telegram notification references the Telegram trigger even when the webhook trigger is the execution path.
- The workflow export is inactive and contains no verified live credentials.

Do not activate this workflow unchanged.

## Next implementation steps

1. Rework the ingestion workflow to consume `recruitment_cv_ingestion_jobs` IDs and private storage paths; retrieve file bytes server-side using a service credential, never from the browser.
2. Extract PDF/Word/image text; use OCR only when text extraction is empty or insufficient.
3. Parse to a validated JSON contract with nulls for missing values, source evidence, and confidence per field.
4. Upsert `recruitment_candidates` + `recruitment_profiles`; link the intake job to the candidate and mark the job `parsed` or `needs_review`.
5. Build filters and natural-language matching against this central pool.
6. Add internet sourcing as a separate search source, deduplicating results before candidate creation.
7. Preserve the existing Omega approval and staff-activation path. Model each company handoff as a separate submission so one candidate can be referred to multiple companies.

## Validation boundaries

- Database migrations for security and the intake queue were applied and verified in the connected Supabase project.
- Deployed `dispatch-cv-intake` as an active Edge Function with platform JWT verification enabled; it checks Nexus-owner authorization before dispatch.
- The dispatcher has not been exercised with a real authenticated user because no user session was available in this execution environment.
- No real CV was uploaded as part of implementation testing.
- No n8n workflow was activated or changed.
- A local frontend build could not be run from this environment because the GitHub repository could not be cloned; run `pnpm install --frozen-lockfile`, `pnpm build`, and `pnpm lint` in CI or the developer environment before merging.
