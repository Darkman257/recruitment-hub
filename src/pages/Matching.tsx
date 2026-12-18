import { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness, Search, Target, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { supabase } from '@/lib/supabase';

type Organization = {
  id: string;
  name: string;
  role: string;
};

type ExistingSubmission = {
  candidate_id: string;
  job_position_id: string | null;
  status: string;
};

type Job = {
  id: string;
  organization_id: string;
  title: string;
  department: string | null;
  requirements: string | null;
  status: string;
};

type EvidenceItem = {
  source_text: string | null;
  page: number | null;
  confidence: number | null;
};

type Profile = {
  years_experience: number | null;
  skills: string[] | null;
  education: string | null;
  current_role: string | null;
  target_role: string | null;
  last_company: string | null;
  ai_summary: string | null;
  review_status: 'pending' | 'needs_review' | 'approved';
  field_evidence: Record<string, EvidenceItem> | null;
};

type Candidate = {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  summary: string | null;
  pool_visibility: 'platform_only' | 'organization_only' | 'shared';
  sharing_consent_status: 'unknown' | 'pending' | 'consented' | 'withdrawn';
  pool_owner_organization_id: string | null;
  recruitment_profiles: Profile | Profile[] | null;
};

type MatchResult = {
  candidate: Candidate;
  profile: Profile | null;
  score: number | null;
  matched: string[];
  missing: string[];
};

const STOP_WORDS = new Set([
  'and', 'or', 'the', 'with', 'for', 'from', 'years', 'year', 'experience',
  'required', 'requirement', 'must', 'have', 'has', 'ability', 'good', 'strong',
  'في', 'من', 'على', 'الى', 'إلى', 'مع', 'عن', 'و', 'او', 'أو', 'خبرة', 'سنوات',
  'مطلوب', 'يفضل', 'اجادة', 'إجادة', 'العمل', 'بخبرة', 'خبرات',
]);

function tokenize(value: string): string[] {
  const matches = value.toLocaleLowerCase().match(/[a-z0-9+#.]+|[\u0600-\u06ff]{2,}/g) ?? [];
  return [...new Set(matches.filter((token) => token.length > 1 && !STOP_WORDS.has(token)))];
}

function getProfile(candidate: Candidate): Profile | null {
  const relation = candidate.recruitment_profiles;
  if (Array.isArray(relation)) return relation[0] ?? null;
  return relation;
}

function isCandidateEligibleForOrganization(candidate: Candidate, organizationId: string): boolean {
  if (candidate.pool_visibility === 'shared') {
    return candidate.sharing_consent_status === 'consented';
  }
  return candidate.pool_visibility === 'organization_only'
    && candidate.pool_owner_organization_id === organizationId;
}

function calculateMatch(candidate: Candidate, requirements: string): MatchResult {
  const profile = getProfile(candidate);
  const required = tokenize(requirements);
  if (!profile || !required.length) {
    return { candidate, profile, score: null, matched: [], missing: required };
  }

  const candidateText = [
    candidate.summary ?? '',
    profile.years_experience === null ? '' : String(profile.years_experience),
    profile.current_role ?? '',
    profile.target_role ?? '',
    profile.education ?? '',
    profile.last_company ?? '',
    profile.ai_summary ?? '',
    ...(profile.skills ?? []),
  ].join(' ');
  const candidateTokens = new Set(tokenize(candidateText));
  const matched = required.filter((token) => candidateTokens.has(token));
  const missing = required.filter((token) => !candidateTokens.has(token));

  return {
    candidate,
    profile,
    score: Math.round((matched.length / required.length) * 100),
    matched,
    missing,
  };
}

export default function Matching() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [submissions, setSubmissions] = useState<ExistingSubmission[]>([]);
  const [submittingCandidateId, setSubmittingCandidateId] = useState<string | null>(null);
  const [openingCvCandidateId, setOpeningCvCandidateId] = useState<string | null>(null);
  const [submissionNotice, setSubmissionNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const loadOrganizations = useCallback(async () => {
    const { data, error: queryError } = await supabase.rpc('get_my_recruitment_organizations');
    if (queryError) {
      setError(queryError.message);
      setLoading(false);
      return;
    }
    const available = (data ?? []) as Organization[];
    setOrganizations(available);
    setOrganizationId((current) =>
      current && available.some((organization) => organization.id === current)
        ? current
        : available[0]?.id ?? ''
    );
    if (!available.length) setLoading(false);
  }, []);

  const loadWorkspace = useCallback(async (selectedOrganizationId: string) => {
    setError('');
    const [jobResult, candidateResult, submissionResult] = await Promise.all([
      supabase
        .from('recruitment_job_positions')
        .select('id, organization_id, title, department, requirements, status')
        .eq('organization_id', selectedOrganizationId)
        .eq('status', 'open')
        .order('created_at', { ascending: false }),
      supabase
        .from('recruitment_candidates')
        .select('id, full_name, phone, email, summary, pool_visibility, sharing_consent_status, pool_owner_organization_id, recruitment_profiles(years_experience, skills, education, current_role, target_role, last_company, ai_summary, review_status, field_evidence)')
        .order('created_at', { ascending: false })
        .limit(250),
      supabase
        .from('recruitment_candidate_submissions')
        .select('candidate_id, job_position_id, status')
        .eq('organization_id', selectedOrganizationId),
    ]);

    if (jobResult.error) {
      setError(jobResult.error.message);
      setJobs([]);
    } else {
      const availableJobs = (jobResult.data ?? []) as Job[];
      setJobs(availableJobs);
      setJobId((current) =>
        current && availableJobs.some((job) => job.id === current)
          ? current
          : availableJobs[0]?.id ?? ''
      );
    }

    if (candidateResult.error) {
      setError((current) => current ? current + ' · ' + candidateResult.error.message : candidateResult.error.message);
      setCandidates([]);
    } else {
      setCandidates((candidateResult.data ?? []) as Candidate[]);
    }

    if (submissionResult.error) {
      setError((current) => current ? current + ' · ' + submissionResult.error.message : submissionResult.error.message);
      setSubmissions([]);
    } else {
      setSubmissions((submissionResult.data ?? []) as ExistingSubmission[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadOrganizations);
  }, [loadOrganizations]);

  useEffect(() => {
    if (!organizationId) return;
    void Promise.resolve().then(() => {
      setLoading(true);
      setSubmissionNotice('');
      setJobs([]);
      setCandidates([]);
      return loadWorkspace(organizationId);
    });
  }, [loadWorkspace, organizationId]);

  const selectedOrganization = organizations.find((organization) => organization.id === organizationId);
  const canSubmitCandidates = !!selectedOrganization
    && ['platform_admin', 'owner', 'admin', 'recruiter'].includes(selectedOrganization.role);

  const openCandidateCv = async (candidateId: string) => {
    if (!organizationId || openingCvCandidateId) return;
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      setError('Allow pop-ups to open the private candidate CV.');
      return;
    }

    setOpeningCvCandidateId(candidateId);
    setError('');
    const { data, error: viewerError } = await supabase.functions.invoke('get-candidate-cv-url', {
      body: { candidate_id: candidateId, organization_id: organizationId },
    });

    if (viewerError || typeof data?.signed_url !== 'string') {
      previewWindow.close();
      setError(viewerError?.message ?? data?.error ?? 'Private CV access was denied.');
    } else {
      previewWindow.opener = null;
      previewWindow.location.href = data.signed_url;
    }
    setOpeningCvCandidateId(null);
  };

  const submitCandidate = async (result: MatchResult) => {
    if (!selectedJob || !result.profile || result.profile.review_status !== 'approved' || result.score === null || !canSubmitCandidates) return;
    if (!isCandidateEligibleForOrganization(result.candidate, organizationId)) return;

    setSubmittingCandidateId(result.candidate.id);
    setSubmissionNotice('');
    setError('');

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      setError(userError?.message ?? 'Sign in again before submitting a candidate.');
      setSubmittingCandidateId(null);
      return;
    }

    const { error: insertError } = await supabase
      .from('recruitment_candidate_submissions')
      .insert({
        organization_id: organizationId,
        candidate_id: result.candidate.id,
        job_position_id: selectedJob.id,
        status: 'submitted',
        source: 'central_pool',
        match_score: result.score,
        match_evidence: {
          algorithm: 'keyword-overlap-v1',
          matched_terms: result.matched,
          missing_terms: result.missing,
          requirement_text: selectedJob.requirements,
        },
        submitted_by: userData.user.id,
      });

    if (insertError) {
      setError(`Could not submit ${result.candidate.full_name}: ${insertError.message}`);
    } else {
      await loadWorkspace(organizationId);
      setSubmissionNotice(`Submitted ${result.candidate.full_name} to ${selectedJob.title} for company review.`);
    }
    setSubmittingCandidateId(null);
  };

  const selectedJob = jobs.find((job) => job.id === jobId) ?? null;
  const results = (() => {
    if (!selectedJob?.requirements?.trim()) return [];
    const term = search.trim().toLocaleLowerCase();
    return candidates
      .map((candidate) => calculateMatch(candidate, selectedJob.requirements ?? ''))
      .filter((result) => !term || result.candidate.full_name.toLocaleLowerCase().includes(term))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  })();

  const visibleResults = results.filter((result) =>
    isCandidateEligibleForOrganization(result.candidate, organizationId)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-white">
            <Target size={21} className="text-cyan-400" /> CANDIDATE MATCHING
          </h2>
          <p className="mt-1 text-xs font-bold uppercase tracking-widest text-slate-500">
            Transparent keyword match · Candidate evidence · Consent-scoped pool
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (organizationId) {
              setLoading(true);
              void loadWorkspace(organizationId);
            }
          }}
          disabled={loading || !organizationId}
          className="flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-bold text-slate-300 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <GlassCard className="grid gap-3 p-4 md:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Company workspace</span>
          <select
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
            className="h-10 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-xs text-white outline-none focus:border-cyan-500/50"
          >
            {organizations.map((organization) => (
              <option key={organization.id} value={organization.id}>{organization.name} · {organization.role}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Open job requirement</span>
          <select
            value={jobId}
            onChange={(event) => setJobId(event.target.value)}
            disabled={!jobs.length}
            className="h-10 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-xs text-white outline-none focus:border-cyan-500/50 disabled:opacity-40"
          >
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>{job.title}{job.department ? ' · ' + job.department : ''}</option>
            ))}
          </select>
        </label>
      </GlassCard>

      {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300">{error}</p>}
      {submissionNotice && <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">{submissionNotice}</p>}
      {!canSubmitCandidates && organizationId && (
        <p className="rounded-lg border border-amber-500/15 bg-amber-500/5 p-3 text-[10px] text-amber-300">
          This workspace is read-only for your role. Candidate submissions require recruiter, admin, or owner access.
        </p>
      )}

      {!loading && organizations.length === 0 && (
        <GlassCard className="p-6 text-xs text-amber-300">No active company workspace is assigned to this account.</GlassCard>
      )}

      {!loading && organizationId && jobs.length === 0 && (
        <GlassCard className="p-8 text-center">
          <BriefcaseBusiness size={26} className="mx-auto mb-3 text-slate-600" />
          <p className="text-sm font-bold text-slate-300">No open job requirements</p>
          <p className="mt-1 text-xs text-slate-500">Create an open job in Jobs Catalog before matching candidates.</p>
        </GlassCard>
      )}

      {selectedJob && (
        <>
          <GlassCard className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">Selected requirement</p>
                <h3 className="mt-1 text-sm font-black text-white">{selectedJob.title}</h3>
                <p className="mt-1 text-[10px] text-slate-500">{selectedJob.department || 'Department not specified'}</p>
              </div>
              <span className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-1.5 text-[10px] font-bold text-cyan-300">
                {visibleResults.length} eligible profiles
              </span>
            </div>
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-400">{selectedJob.requirements || 'No requirements entered.'}</p>
            <p className="flex items-start gap-2 rounded-lg border border-amber-500/15 bg-amber-500/5 p-3 text-[10px] leading-relaxed text-amber-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              This is a transparent keyword-overlap preview, not an AI decision or semantic ranking. Review the source CV and evidence before any hiring action.
            </p>
          </GlassCard>

          <GlassCard className="flex items-center gap-3 px-4 py-3">
            <Search size={15} className="text-slate-500" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter eligible candidates by name..."
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-600"
            />
          </GlassCard>

          {!selectedJob.requirements?.trim() ? (
            <GlassCard className="p-6 text-xs text-amber-300">Add job requirements in Jobs Catalog to calculate a transparent keyword match.</GlassCard>
          ) : visibleResults.length === 0 ? (
            <GlassCard className="p-8 text-center text-xs text-slate-500">No consent-eligible candidate profiles are available for this requirement.</GlassCard>
          ) : (
            <div className="space-y-3">
              {visibleResults.map((result) => (
                <GlassCard key={result.candidate.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-white">{result.candidate.full_name}</h3>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {result.profile?.target_role || result.profile?.current_role || 'Role not extracted'}
                        {result.profile?.years_experience !== null && result.profile?.years_experience !== undefined
                          ? ' · ' + result.profile.years_experience + ' years'
                          : ''}
                      </p>
                    </div>
                    <div className="min-w-24 text-right">
                      {result.score === null ? (
                        <span className="text-[10px] font-bold text-slate-500">No profile score</span>
                      ) : (
                        <>
                          <p className="text-xl font-black tabular-nums text-cyan-300">{result.score}%</p>
                          <p className="text-[9px] uppercase tracking-widest text-slate-500">Keyword overlap</p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px]">
                    <span className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-slate-400">
                      <ShieldCheck size={11} /> Sharing authorized
                    </span>
                    <span className={`rounded-md border px-2 py-1 ${result.profile?.review_status === 'approved' ? 'border-emerald-500/20 text-emerald-300' : 'border-amber-500/20 text-amber-300'}`}>
                      Profile: {result.profile?.review_status ?? 'missing'}
                    </span>
                  </div>

                  {result.profile?.field_evidence && Object.entries(result.profile.field_evidence)
                    .filter(([, evidence]) => typeof evidence?.source_text === 'string' && evidence.source_text.trim())
                    .slice(0, 3).length > 0 && (
                    <div className="rounded-lg border border-white/5 bg-black/20 p-3">
                      <p className="mb-2 text-[9px] font-black uppercase tracking-widest text-cyan-300">CV source evidence</p>
                      <div className="space-y-2">
                        {Object.entries(result.profile.field_evidence)
                          .filter(([, evidence]) => typeof evidence?.source_text === 'string' && evidence.source_text.trim())
                          .slice(0, 3)
                          .map(([field, evidence]) => (
                            <div key={field}>
                              <p className="text-[9px] font-bold uppercase text-slate-500">{field.replaceAll('_', ' ')}</p>
                              <p className="mt-0.5 text-[10px] leading-relaxed text-slate-300">{evidence.source_text}</p>
                              <p className="mt-0.5 text-[9px] text-slate-600">
                                {evidence.page ? `Page ${evidence.page}` : 'Page not recorded'}
                                {typeof evidence.confidence === 'number' ? ` · ${Math.round(evidence.confidence * 100)}% confidence` : ''}
                              </p>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-emerald-400">Matched terms</p>
                      <p className="text-xs leading-relaxed text-slate-300">{result.matched.join(' · ') || 'No matching terms'}</p>
                    </div>
                    <div>
                      <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-amber-400">Missing terms</p>
                      <p className="text-xs leading-relaxed text-slate-400">{result.missing.join(' · ') || 'None'}</p>
                    </div>
                  </div>

                  {result.profile?.review_status !== 'approved' && (
                    <p className="flex items-center gap-2 text-[10px] text-amber-300">
                      <AlertTriangle size={12} /> Profile requires human review before advancing.
                    </p>
                  )}
                  {result.profile?.review_status === 'approved' && result.score !== null && result.score >= 60 && (
                    <p className="flex items-center gap-2 text-[10px] text-emerald-300">
                      <CheckCircle2 size={12} /> Meets the preliminary keyword threshold; still requires recruiter assessment.
                    </p>
                  )}
                  {submissions.some((submission) =>
                    submission.candidate_id === result.candidate.id
                    && submission.job_position_id === selectedJob.id
                    && !['rejected', 'withdrawn'].includes(submission.status)
                  ) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
                      <p className="text-[10px] font-bold text-cyan-300">Already submitted to this job.</p>
                      <button
                        type="button"
                        onClick={() => void openCandidateCv(result.candidate.id)}
                        disabled={openingCvCandidateId !== null}
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-[10px] font-bold text-slate-300 hover:bg-white/5 disabled:opacity-40"
                      >
                        {openingCvCandidateId === result.candidate.id ? 'Opening CV...' : 'Open private CV'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex justify-end border-t border-white/5 pt-3">
                      <button
                        type="button"
                        onClick={() => void submitCandidate(result)}
                        disabled={
                          !canSubmitCandidates
                          || result.profile?.review_status !== 'approved'
                          || result.score === null
                          || !isCandidateEligibleForOrganization(result.candidate, organizationId)
                          || submittingCandidateId !== null
                        }
                        className="flex h-9 items-center gap-2 rounded-lg bg-cyan-600 px-4 text-[10px] font-black uppercase tracking-wider text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        {submittingCandidateId === result.candidate.id ? 'Submitting...' : 'Submit to company'}
                      </button>
                    </div>
                  )}
                </GlassCard>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
