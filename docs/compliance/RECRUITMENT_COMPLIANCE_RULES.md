# Recruitment Compliance Rules (Phase 1)
**Region:** Egypt

## 1. Candidate Privacy (PII)
- Mobile numbers and full names must be handled as sensitive data.
- CVs must be stored in secure storage (Supabase Storage) and NOT committed to Git.
- Local CSV backups (`candidates_master.csv`) must be ignored by Git.

## 2. Outreach Protocols (WhatsApp/Call)
- **Screening:** Allowed (Read-only/Outreach).
- **Salary Discussion:** Requires manual HR review. No automated salary commitments.
- **Hiring Wordings:** Any template containing "Hired", "Contract", or "Salary" must be marked for Review.

## 3. The "Omega Wall"
- No direct `INSERT` into Omega Staff from Recruitment.
- Transfer must go to `recruitment_onboarding_queue`.
- Onboarding requires a secondary verification of mandatory Egyptian documents (National ID, Criminal Record, etc.).
