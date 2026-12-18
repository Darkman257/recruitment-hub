import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  cleanText,
  isRecord,
  validateExtraction,
  type JsonRecord,
} from '../_shared/cvExtractionContract.ts';

type CallbackEvent = 'processing' | 'completed' | 'failed';

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 1_000_000;

function jsonResponse(body: JsonRecord, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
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
  // Keep the privileged key inside Supabase; it is never sent to n8n or the browser.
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
      .in('status', ['queued', 'processing'])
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
    // Leave transient persistence failures retryable; do not create partial candidate rows.
    return jsonResponse({ error: 'Could not persist the extracted candidate.', code: 'PERSISTENCE_FAILED' }, 500);
  }

  return jsonResponse({
    ok: true,
    job_id: jobId,
    result: data,
    review_reasons: validated.reviewReasons,
  });
});
