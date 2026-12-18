export type JsonRecord = Record<string, unknown>;

const MAX_RAW_TEXT_CHARS = 180_000;
const MAX_FIELD_CHARS = 4_000;
const REVIEW_CONFIDENCE_THRESHOLD = 0.75;

export function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cleanText(value: unknown, max = MAX_FIELD_CHARS): string | null {
  if (typeof value !== 'string') return null;
  const result = value.trim();
  if (!result) return null;
  return result.slice(0, max);
}

function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 100);
}

export function validateExtraction(
  value: unknown,
): { extraction: JsonRecord; reviewReasons: string[] } | null {
  if (!isRecord(value) || !isRecord(value.candidate)) return null;

  const sourceCandidate = value.candidate;
  const candidate: JsonRecord = {
    full_name: cleanText(sourceCandidate.full_name, 250),
    phone: cleanText(sourceCandidate.phone, 80),
    email: cleanText(sourceCandidate.email, 254)?.toLowerCase() ?? null,
    current_role: cleanText(sourceCandidate.current_role, 250),
    target_role: cleanText(sourceCandidate.target_role, 250),
    years_experience: Number.isInteger(sourceCandidate.years_experience)
      && Number(sourceCandidate.years_experience) >= 0
      && Number(sourceCandidate.years_experience) <= 60
      ? Number(sourceCandidate.years_experience)
      : null,
    skills: cleanStringArray(sourceCandidate.skills),
    education: cleanText(sourceCandidate.education, 2_000),
    last_company: cleanText(sourceCandidate.last_company, 250),
    summary: cleanText(sourceCandidate.summary, 4_000),
    city: cleanText(sourceCandidate.city, 150),
    languages: cleanStringArray(sourceCandidate.languages),
    certifications: cleanStringArray(sourceCandidate.certifications),
    employment_history: Array.isArray(sourceCandidate.employment_history)
      ? sourceCandidate.employment_history.slice(0, 30)
      : [],
    projects: Array.isArray(sourceCandidate.projects) ? sourceCandidate.projects.slice(0, 30) : [],
  };

  const originalEmail = candidate.email;
  if (typeof originalEmail === 'string' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(originalEmail)) {
    candidate.email = null;
  }

  const rawText = cleanText(value.raw_text, MAX_RAW_TEXT_CHARS);
  const fieldEvidence = isRecord(value.field_evidence) ? value.field_evidence : {};
  const reviewReasons: string[] = [];

  if (!candidate.full_name) reviewReasons.push('missing_full_name');
  if (typeof sourceCandidate.years_experience === 'number' && candidate.years_experience === null) {
    reviewReasons.push('invalid_years_experience');
  }
  if (originalEmail && candidate.email === null) reviewReasons.push('invalid_email');
  if (!rawText) reviewReasons.push('missing_raw_text');

  const fieldsToVerify = [
    'full_name', 'phone', 'email', 'current_role', 'target_role',
    'years_experience', 'skills', 'education', 'last_company', 'summary',
  ];

  for (const field of fieldsToVerify) {
    const fieldValue = candidate[field];
    const hasValue = Array.isArray(fieldValue)
      ? fieldValue.length > 0
      : fieldValue !== null && fieldValue !== '';
    if (!hasValue) continue;

    const evidence = fieldEvidence[field];
    if (!isRecord(evidence)) {
      reviewReasons.push(`missing_evidence:${field}`);
      continue;
    }

    const sourceText = cleanText(evidence.source_text, 1_000);
    const page = Number.isInteger(evidence.page) && Number(evidence.page) > 0
      ? Number(evidence.page)
      : null;
    if (!sourceText && page === null) reviewReasons.push(`missing_evidence:${field}`);

    const confidence = typeof evidence.confidence === 'number' ? evidence.confidence : null;
    if (confidence === null || confidence < 0 || confidence > 1) {
      reviewReasons.push(`invalid_confidence:${field}`);
    } else if (confidence < REVIEW_CONFIDENCE_THRESHOLD) {
      reviewReasons.push(`low_confidence:${field}`);
    }
  }

  const sanitizedEvidence: JsonRecord = {};
  for (const [field, item] of Object.entries(fieldEvidence)) {
    if (!isRecord(item)) continue;
    sanitizedEvidence[field] = {
      source_text: cleanText(item.source_text, 1_000),
      page: Number.isInteger(item.page) && Number(item.page) > 0 ? Number(item.page) : null,
      confidence: typeof item.confidence === 'number' && item.confidence >= 0 && item.confidence <= 1
        ? item.confidence
        : null,
    };
  }

  return {
    extraction: {
      candidate,
      raw_text: rawText,
      field_evidence: sanitizedEvidence,
      extraction_version: cleanText(value.extraction_version, 100) ?? 'cv-parser-v1',
    },
    reviewReasons: [...new Set(reviewReasons)],
  };
}
