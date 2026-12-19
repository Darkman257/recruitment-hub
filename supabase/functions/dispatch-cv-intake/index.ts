import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function readKeySet(raw: string | undefined, fallback: string | undefined): string {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // Fall through to the legacy publishable key when the key set is unavailable.
    }
  }
  return fallback ?? '';
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = req.headers.get('Authorization');
  const token = authorization?.replace(/^Bearer\s+/i, '');
  if (!authorization || !token || token === authorization) {
    return jsonResponse({ error: 'A signed-in user session is required.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const publishableKey = readKeySet(
    Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
    Deno.env.get('SUPABASE_ANON_KEY'),
  );
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase function environment is incomplete.' }, 500);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired user session.' }, 401);
  }

  const { data: isOwner, error: ownerError } = await userClient.rpc('is_nexus_owner');
  if (ownerError || isOwner !== true) {
    return jsonResponse({ error: 'Nexus owner authorization is required.' }, 403);
  }

  let body: { job_id?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }

  const jobId = body.job_id?.trim();
  if (!jobId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId)) {
    return jsonResponse({ error: 'A valid job_id is required.' }, 400);
  }

  const webhookUrl = Deno.env.get('N8N_CV_WEBHOOK_URL');
  const webhookSecret = Deno.env.get('N8N_CV_WEBHOOK_SECRET');
  if (!webhookUrl || !webhookSecret) {
    return jsonResponse({
      error: 'CV parser webhook is not configured yet.',
      code: 'CV_WEBHOOK_NOT_CONFIGURED',
      job_id: jobId,
    }, 503);
  }

  let parsedWebhookUrl: URL;
  try {
    parsedWebhookUrl = new URL(webhookUrl);
  } catch {
    return jsonResponse({ error: 'N8N_CV_WEBHOOK_URL is invalid.' }, 500);
  }
  if (parsedWebhookUrl.protocol !== 'https:') {
    return jsonResponse({ error: 'The CV parser webhook must use HTTPS.' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: job, error: jobError } = await adminClient
    .from('recruitment_cv_ingestion_jobs')
    .select('id, status, storage_path, original_filename, mime_type, file_size, uploaded_by')
    .eq('id', jobId)
    .maybeSingle();

  if (jobError) return jsonResponse({ error: 'Could not load the CV intake job.' }, 500);
  if (!job) return jsonResponse({ error: 'CV intake job not found.' }, 404);
  if (job.uploaded_by !== userData.user.id) {
    return jsonResponse({ error: 'You cannot dispatch a file uploaded by another user.' }, 403);
  }
  if (!['uploaded', 'failed'].includes(job.status)) {
    return jsonResponse({ error: 'This CV job is already queued or processed.', status: job.status }, 409);
  }

  const { data: signedFile, error: signedFileError } = await adminClient.storage
    .from('recruitment-media')
    .createSignedUrl(job.storage_path, 300);

  if (signedFileError || !signedFile?.signedUrl) {
    return jsonResponse({ error: 'Could not create a temporary private CV download URL.' }, 500);
  }

  const { data: updatedJob, error: updateError } = await adminClient
    .from('recruitment_cv_ingestion_jobs')
    .update({ status: 'queued', error_message: null })
    .eq('id', jobId)
    .in('status', ['uploaded', 'failed'])
    .select('id')
    .maybeSingle();

  if (updateError || !updatedJob) {
    return jsonResponse({ error: 'Could not reserve this CV job for processing.' }, 409);
  }

  try {
    const webhookResponse = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NEXUS-CV-SECRET': webhookSecret,
      },
      body: JSON.stringify({
        event: 'recruitment.cv.uploaded',
        job_id: job.id,
        bucket: 'recruitment-media',
        storage_path: job.storage_path,
        download_url: signedFile.signedUrl,
        download_url_expires_in: 300,
        original_filename: job.original_filename,
        mime_type: job.mime_type,
        file_size: job.file_size,
        uploaded_by: job.uploaded_by,
      }),
    });

    if (!webhookResponse.ok) {
      await adminClient
        .from('recruitment_cv_ingestion_jobs')
        .update({
          status: 'failed',
          error_message: `Parser webhook returned HTTP ${webhookResponse.status}`,
        })
        .eq('id', jobId)
        .eq('status', 'queued');
      return jsonResponse({ error: 'CV parser webhook rejected the job.' }, 502);
    }
  } catch {
    await adminClient
      .from('recruitment_cv_ingestion_jobs')
      .update({ status: 'failed', error_message: 'Could not reach parser webhook.' })
      .eq('id', jobId)
      .eq('status', 'queued');
    return jsonResponse({ error: 'Could not reach CV parser webhook.' }, 502);
  }

  return jsonResponse({ ok: true, status: 'queued', job_id: jobId });
});
