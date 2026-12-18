import { createClient } from 'npm:@supabase/supabase-js@2';

type JsonRecord = Record<string, unknown>;
type CallbackEvent = 'processing' | 'completed' | 'failed';

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 1_000_000;
const MAX_RAW_TEXT_CHARS = 180_000;
const MAX_FIELD_CHARS = 4_000;
const REVIEW_CONFIDENCE_THRESHOLD = 0.75;

function jsonResponse(body: JsonRecord, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function cleanText(value: unknown, max = MAX_FIELD_CHARS): string | null {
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

function validateExtraction(value: unknown): { extraction: JsonRecord; reviewReasons: string[] } | null {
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

  const email = candidate.email;
  if (typeof email === 'string' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    candidate.email = null;
  }

  const rawText = cleanText(value.raw_text, MAX_RAW_TEXT_CHARS);
  const fieldEvidence = isRecord(value.field_evidence) ? value.field_evidence : {};
  const reviewReasons: string[] = [];

  if (!candidate.full_name) reviewReasons.push('missing_full_name');
  if (typeof sourceCandidate.years_experience === 'number' && candidate.years_experience === null) {
    reviewReasons.push('invalid_years_experience');
  }
  if (email && candidate.email === null) reviewReasons.push('invalid_email');
  if (!rawText) reviewReasons.push('missing_raw_text');

  const fieldsToVerify = [
    'full_name', 'phone', 'email', 'current_role', 'target_role',
    'years_experience', 'skills', 'education', 'last_company', 'summary',
  ];

  for (const field of fieldsToVerify) {
    const fieldValue = candidate[field];
    const hasValue = Array.isArray(fieldValue) ? fieldValue.length > 0 : fieldValue !== null && fieldValue !== '';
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

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const configuredSecret = Deno.env.get('N8N_CV_WEBHOOK_SECRET') ?? '';
  const suppliedSecret = req.headers.get('X-NEXUS-CV-SECRET') ?? '';
  if (!configuredSecret || !suppliedSecret || !constantTimeEqual(configuredSecret, suppliedSecret)) {
    return jsonResponse({ error: 'Unauthorized parser callback.' }, 401);
  }

  const contentLength = Number(req.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) return jsonResponse({ error: 'Request body is too large.' }, 413);

  const bodyText = await req.text();
  if (new TextEncoder().encode(bodyText).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request body is too large.' }, 413);
  }

  let body: JsonRecord;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (!isRecord(parsed)) return jsonResponse({ error: 'Request body must be a JSON object.' }, 400);
    body = parsed;
  } catch {
    return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }

  const event = body.event as CallbackEvent;
  const jobId = typeof body.job_id === 'string' ? body.job_id.trim() : '';
  if (!JOB_ID_PATTERN.test(jobId)) return jsonResponse({ error: 'A valid job_id is required.' }, 400);
  if (!['processing', 'completed', 'failed'].includes(event)) {
    return jsonResponse({ error: 'Unsupported callback event.' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  // Use the platform-provided legacy JWT service key internally. Never send it to n8n.
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase server environment is incomplete.' }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (event === 'processing') {
    const { data, error } = await admin
      .from('recruitment_cv_ingestion_jobs')
      .update({ status: 'processing', error_message: null })
      .eq('id', jobId)
      .eq('status', 'queued')
      .select('id')
      .maybeSingle();

    if (error) return jsonResponse({ error: 'Could not mark the CV job as processing.' }, 500);
    if (!data) return jsonResponse({ error: 'CV job is not queued or was already processed.' }, 409);
    return jsonResponse({ ok: true, job_id: jobId, status: 'processing' });
  }

  if (event === 'failed') {
    const message = cleanText(body.error, 1_000) ?? 'Parser reported a processing failure.';
    const { data, error } = await admin
      .from('recruitment_cv_ingestion_jobs')
      .update({ status: 'failed', error_message: message })
      .eq('id', jobId)
      .in('status', ['queued', 'processing'])
      .select('id')
      .maybeSingle();

    if (error) return jsonResponse({ error: 'Could not record the parser failure.' }, 500);
    if (!data) return jsonResponse({ error: 'CV job is not in a failed-able state.' }, 409);
    return jsonResponse({ ok: true, job_id: jobId, status: 'failed' });
  }

  const validated = validateExtraction(body.extraction);
  if (!validated) return jsonResponse({ error: 'Extraction must contain a candidate object.' }, 400);

  const { data, error } = await admin.rpc('complete_recruitment_cv_intake', {
    p_job_id: jobId,
    p_extraction: validated.extraction,
    p_review_reasons: validated.reviewReasons,
  });

  if (error) {
    // Keep the job retryable; the n8n workflow should retry transient callback failures.
    return jsonResponse({ error: 'Could not persist the extracted candidate.', code: 'PERSISTENCE_FAILED' }, 500);
  }

  return jsonResponse({
    ok: true,
    job_id: jobId,
    result: data,
    review_reasons: validated.reviewReasons,
  });
});
