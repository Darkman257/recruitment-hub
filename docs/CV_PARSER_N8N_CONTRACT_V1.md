# Recruitment HUB — CV Parser Contract v1

Status: implementation contract committed to the feature branch; not deployed to production.

## Security boundary

- Browser uploads only to the private `recruitment-media` bucket.
- `dispatch-cv-intake` authenticates the signed-in Nexus owner.
- The dispatcher sends n8n a five-minute signed download URL for the exact private object. Do not send Supabase service credentials to n8n.
- n8n must authenticate its inbound webhook with the `X-NEXUS-CV-SECRET` header.
- n8n calls `complete-cv-intake` using the same header. The Edge Function validates it before any database operation.
- `complete-cv-intake` must be deployed with `verify_jwt = false` because it uses a dedicated machine-to-machine secret header. The shared secret must be long, random, unique to this integration, and stored only in Supabase Function Secrets and an n8n Header Auth credential.
- The callback uses the platform-provided `SUPABASE_SERVICE_ROLE_KEY` internally. It must never be sent to n8n, a model provider, or the browser.
- Do not activate the old Omega CV workflow unchanged. Do not import PowerShield credentials or workflow secrets: that public repository previously exposed credentials and they must be rotated first.

## Supabase Function Secrets

Configure these in the Supabase Edge Function Secrets interface:

| Secret | Used by | Value |
|---|---|---|
| `N8N_CV_WEBHOOK_URL` | `dispatch-cv-intake` | HTTPS Production URL of the n8n Webhook node |
| `N8N_CV_WEBHOOK_SECRET` | dispatcher + callback | Long random shared secret; same value in n8n Header Auth |

Do not put values in Git, source files, chat, workflow exports, or execution logs.

## n8n workflow

1. **Webhook** — POST, production URL, Header Auth credential matching `X-NEXUS-CV-SECRET`.
2. **Validate event** — require `event = recruitment.cv.uploaded`, a UUID `job_id`, a known MIME type, and a non-empty `download_url`.
3. **Callback: processing** — POST `{ "event": "processing", "job_id": "..." }` to the Supabase `complete-cv-intake` function, with `X-NEXUS-CV-SECRET`.
4. **Download file** — HTTP GET the supplied signed `download_url`. Do not use a public Storage URL or a service key.
5. **Extract text** — choose a real extractor by MIME type. For image files and scanned PDFs, run OCR. Preserve page boundaries when available. A successful file download is not successful text extraction.
6. **Normalize** — clean whitespace and obvious encoding artifacts without changing names, dates, employers, qualifications, or numeric values.
7. **LLM structured extraction** — return only the JSON contract below. Missing values must be `null` or empty arrays. Never infer a phone, email, date, qualification, or employer.
8. **Validate output** — validate types and field limits before callback. Attach evidence to every populated field.
9. **Callback: completed** — POST the extraction to `complete-cv-intake`.
10. **Error branch** — on a terminal file/OCR/parser error, call the same function with `event = failed` and a concise non-sensitive error. For transient HTTP/database errors, retry with backoff; do not mark a job failed merely because a callback timed out.

## Callback endpoint

`POST https://<SUPABASE_PROJECT_REF>.supabase.co/functions/v1/complete-cv-intake`

Required header:

`X-NEXUS-CV-SECRET: <configured-in-n8n-credential>`

### Mark processing

```json
{
  "event": "processing",
  "job_id": "00000000-0000-4000-8000-000000000001"
}
```

### Complete extraction

```json
{
  "event": "completed",
  "job_id": "00000000-0000-4000-8000-000000000001",
  "extraction": {
    "extraction_version": "cv-parser-v1",
    "candidate": {
      "full_name": "Example Candidate",
      "phone": null,
      "email": "candidate@example.com",
      "current_role": "Senior Accountant",
      "target_role": "Finance Manager",
      "years_experience": 8,
      "skills": ["Financial Reporting", "Excel"],
      "education": "B.Com Accounting",
      "last_company": "Example Company",
      "summary": "Evidence-backed short summary.",
      "city": "Cairo",
      "languages": ["Arabic", "English"],
      "certifications": [],
      "employment_history": [],
      "projects": []
    },
    "raw_text": "Text extracted from the source CV...",
    "field_evidence": {
      "full_name": {
        "source_text": "Example Candidate",
        "page": 1,
        "confidence": 0.99
      },
      "email": {
        "source_text": "candidate@example.com",
        "page": 1,
        "confidence": 0.99
      },
      "current_role": {
        "source_text": "Senior Accountant",
        "page": 1,
        "confidence": 0.94
      },
      "years_experience": {
        "source_text": "8 years of experience",
        "page": 1,
        "confidence": 0.91
      },
      "skills": {
        "source_text": "Financial Reporting; Excel",
        "page": 2,
        "confidence": 0.88
      }
    }
  }
}
```

### Report terminal failure

```json
{
  "event": "failed",
  "job_id": "00000000-0000-4000-8000-000000000001",
  "error": "Could not extract readable text from the document."
}
```

## Data quality rules

- `full_name` is required to create a candidate. If missing, preserve the extraction on the intake job and set `needs_review`; do not invent a name.
- Phone and email are optional. A missing phone must not block intake.
- `years_experience` must be an integer from 0 to 60 or null.
- Every populated field in the core extraction set must have `field_evidence[field]` with source text or a page number and a confidence value between 0 and 1.
- Confidence below 0.75, missing evidence, invalid values, or missing raw text trigger human review. Model confidence is a review signal, not a statistically calibrated probability.
- Duplicate email or normalized phone triggers `needs_review`; do not silently merge two records.
- The database operation is transactional and idempotent by intake job. Retrying a successful callback must not create a second candidate or document.
- Candidate profiles remain `pending` or `needs_review`. Parsing never approves a candidate, creates a company submission, writes to Omega's `applicants` table, or activates an Omega staff record.

## Acceptance tests before enabling real CVs

Use synthetic CVs only:

1. PDF with selectable text, full name and email.
2. DOCX with missing phone.
3. Scanned PDF/image requiring OCR.
4. CV with missing full name.
5. Same email as an existing candidate.
6. Same phone with different formatting.
7. Low-confidence or evidence-free extracted field.
8. Repeated callback for the same job.
9. Invalid callback secret.
10. Expired signed URL and parser timeout.

Expected: valid data is saved with provenance; incomplete/duplicate data is flagged; invalid requests are rejected; retries are idempotent; no record is sent to Omega automatically.
