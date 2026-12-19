import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNED_URL_TTL_SECONDS = 120;

function readKeySet(raw: string | undefined, fallback: string | undefined): string {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // Fall back to the legacy anon key when the key set is unavailable.
    }
  }
  return fallback ?? '';
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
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

  let body: { candidate_id?: string; organization_id?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }

  const candidateId = body.candidate_id?.trim() ?? '';
  const organizationId = body.organization_id?.trim() ?? '';
  if (!UUID_PATTERN.test(candidateId) || !UUID_PATTERN.test(organizationId)) {
    return jsonResponse({ error: 'Valid candidate_id and organization_id are required.' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const publishableKey = readKeySet(
    Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
    Deno.env.get('SUPABASE_ANON_KEY'),
  );
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase function environment is incomplete.' }, 503);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired user session.' }, 401);
  }

  const { data: isOwner } = await userClient.rpc('is_nexus_owner');
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: organization, error: organizationError } = await admin
    .from('recruitment_organizations')
    .select('id, status')
    .eq('id', organizationId)
    .maybeSingle();

  if (organizationError) return jsonResponse({ error: 'Could not verify company workspace.' }, 500);
  if (!organization || organization.status !== 'active') {
    return jsonResponse({ error: 'Company workspace is unavailable.' }, 403);
  }

  if (isOwner !== true) {
    const { data: membership, error: membershipError } = await admin
      .from('recruitment_organization_memberships')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('user_id', userData.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (membershipError) return jsonResponse({ error: 'Could not verify company membership.' }, 500);
    if (!membership) return jsonResponse({ error: 'Active company membership is required.' }, 403);
  }

  const { data: candidate, error: candidateError } = await admin
    .from('recruitment_candidates')
    .select('id, pool_visibility, sharing_consent_status, pool_owner_organization_id')
    .eq('id', candidateId)
    .maybeSingle();

  if (candidateError) return jsonResponse({ error: 'Could not verify candidate access.' }, 500);
  if (!candidate) return jsonResponse({ error: 'Candidate not found.' }, 404);

  const isSharedWithConsent = candidate.pool_visibility === 'shared'
    && candidate.sharing_consent_status === 'consented';
  const isOrganizationOwned = candidate.pool_visibility === 'organization_only'
    && candidate.pool_owner_organization_id === organizationId;

  if (!isSharedWithConsent && !isOrganizationOwned) {
    return jsonResponse({ error: 'Candidate sharing authorization is not active for this company.' }, 403);
  }

  const { data: submission, error: submissionError } = await admin
    .from('recruitment_candidate_submissions')
    .select('id')
    .eq('candidate_id', candidateId)
    .eq('organization_id', organizationId)
    .in('status', ['draft', 'submitted', 'reviewing', 'shortlisted', 'interviewing', 'offered', 'hired'])
    .limit(1)
    .maybeSingle();

  if (submissionError) return jsonResponse({ error: 'Could not verify candidate submission.' }, 500);
  if (!submission) return jsonResponse({ error: 'An active candidate submission is required to view the CV.' }, 403);

  const { data: document, error: documentError } = await admin
    .from('recruitment_documents')
    .select('storage_bucket, storage_path')
    .eq('candidate_id', candidateId)
    .eq('type', 'cv')
    .eq('storage_bucket', 'recruitment-media')
    .not('storage_path', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (documentError) return jsonResponse({ error: 'Could not locate the private CV document.' }, 500);
  if (!document?.storage_bucket || !document.storage_path) {
    return jsonResponse({ error: 'Private CV document is unavailable.' }, 404);
  }

  const { data: signedFile, error: signedFileError } = await admin.storage
    .from(document.storage_bucket)
    .createSignedUrl(document.storage_path, SIGNED_URL_TTL_SECONDS);

  if (signedFileError || !signedFile?.signedUrl) {
    return jsonResponse({ error: 'Could not create a temporary CV access URL.' }, 500);
  }

  return jsonResponse({
    ok: true,
    signed_url: signedFile.signedUrl,
    expires_in: SIGNED_URL_TTL_SECONDS,
  });
});
