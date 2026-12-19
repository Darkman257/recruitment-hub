import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BriefcaseBusiness, Plus, RefreshCw, Search, PauseCircle, PlayCircle, ClipboardList } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { supabase } from '@/lib/supabase';
import type { JobPosition } from '@/types/recruitment.types';

type RecruitmentOrganization = {
  id: string;
  name: string;
  slug: string;
  organization_type: 'employer' | 'agency';
  role: string;
};

export default function Jobs() {
  const [organizations, setOrganizations] = useState<RecruitmentOrganization[]>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState('');
  const [jobs, setJobs] = useState<JobPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ title: '', department: '', requirements: '' });

  const loadOrganizations = useCallback(async () => {
    const { data, error: organizationError } = await supabase.rpc('get_my_recruitment_organizations');
    if (organizationError) {
      setError(`Could not load company workspaces: ${organizationError.message}`);
      setLoading(false);
      return;
    }

    const available = (data ?? []) as RecruitmentOrganization[];
    setOrganizations(available);
    setSelectedOrganizationId((current) =>
      current && available.some((organization) => organization.id === current)
        ? current
        : available[0]?.id ?? ''
    );
    if (!available.length) setLoading(false);
  }, []);

  const loadJobs = useCallback(async (organizationId: string) => {
    setError('');
    const { data, error: queryError } = await supabase
      .from('recruitment_job_positions')
      .select('id, organization_id, title, department, status, requirements, created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });
    if (queryError) {
      setJobs([]);
      setError(queryError.message);
    } else {
      setJobs((data ?? []) as JobPosition[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadOrganizations);
  }, [loadOrganizations]);

  useEffect(() => {
    if (!selectedOrganizationId) return;
    void Promise.resolve().then(() => {
      setLoading(true);
      return loadJobs(selectedOrganizationId);
    });
  }, [loadJobs, selectedOrganizationId]);

  const canManageJobs = organizations.some((organization) =>
    organization.id === selectedOrganizationId && ['platform_admin', 'owner', 'admin', 'recruiter'].includes(organization.role)
  );

  const filteredJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return jobs;
    return jobs.filter((job) =>
      [job.title, job.department ?? '', job.requirements ?? ''].some((value) => value.toLowerCase().includes(term))
    );
  }, [jobs, search]);

  const createJob = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.title.trim() || !selectedOrganizationId) return;
    setSaving(true);
    setError('');
    const { data, error: insertError } = await supabase
      .from('recruitment_job_positions')
      .insert({
        organization_id: selectedOrganizationId,
        title: form.title.trim(),
        department: form.department.trim() || null,
        requirements: form.requirements.trim() || null,
        status: 'open',
      })
      .select('id, organization_id, title, department, status, requirements, created_at')
      .single();

    if (insertError) setError(insertError.message);
    else {
      setJobs((current) => [data as JobPosition, ...current]);
      setForm({ title: '', department: '', requirements: '' });
      setShowForm(false);
    }
    setSaving(false);
  };

  const toggleStatus = async (job: JobPosition) => {
    const nextStatus = job.status === 'open' ? 'paused' : job.status === 'paused' ? 'open' : null;
    if (!nextStatus) return;
    setError('');
    const { data: updatedJob, error: updateError } = await supabase
      .from('recruitment_job_positions')
      .update({ status: nextStatus })
      .eq('id', job.id)
      .eq('organization_id', selectedOrganizationId)
      .select('id')
      .maybeSingle();
    if (updateError) {
      setError(updateError.message);
    } else if (!updatedJob) {
      setError('Job was not updated. Company access may have changed; refresh the catalog.');
    } else {
      setJobs((current) => current.map((item) => item.id === job.id ? { ...item, status: nextStatus } : item));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-white">
            <BriefcaseBusiness size={21} className="text-cyan-400" /> JOBS CATALOG
          </h2>
          <p className="mt-1 text-xs font-bold uppercase tracking-widest text-slate-500">
            Define the role once · Reuse it to screen the central talent pool
          </p>
        </div>
        <button onClick={() => setShowForm((value) => !value)} disabled={!canManageJobs} className="flex h-9 items-center gap-2 rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-500 disabled:opacity-40">
          <Plus size={14} /> New requirement
        </button>
      </div>

      {organizations.length > 0 && (
        <GlassCard className="flex flex-wrap items-center gap-3 px-4 py-3">
          <label htmlFor="job-organization" className="text-[10px] font-black uppercase tracking-widest text-slate-500">Company workspace</label>
          <select
            id="job-organization"
            value={selectedOrganizationId}
            onChange={(event) => {
              setJobs([]);
              setSelectedOrganizationId(event.target.value);
            }}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500/50"
          >
            {organizations.map((organization) => (
              <option key={organization.id} value={organization.id}>{organization.name} · {organization.role}</option>
            ))}
          </select>
        </GlassCard>
      )}

      {organizations.length === 0 && !loading && (
        <GlassCard className="p-5 text-xs text-amber-300">
          No active company workspace is assigned to this account. Ask a Nexus administrator to grant organization access.
        </GlassCard>
      )}

      {showForm && (
        <GlassCard className="p-5">
          <form onSubmit={createJob} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Job title *</span>
                <input required value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="مثال: مهندس كهرباء موقع" className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-xs text-white outline-none focus:border-cyan-500/50" />
              </label>
              <label className="space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Department</span>
                <input value={form.department} onChange={(event) => setForm((current) => ({ ...current, department: event.target.value }))} placeholder="المكتب الفني / التنفيذ / HR" className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-xs text-white outline-none focus:border-cyan-500/50" />
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Required employee profile</span>
              <textarea rows={5} value={form.requirements} onChange={(event) => setForm((current) => ({ ...current, requirements: event.target.value }))} placeholder="اكتب المواصفات كما تتكلم: سنوات الخبرة، نوع المشروعات، البرامج، المؤهل، الموقع، الراتب، وأي شروط أساسية..." className="w-full resize-y rounded-lg border border-white/10 bg-black/20 p-3 text-xs leading-relaxed text-white outline-none focus:border-cyan-500/50" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="h-9 rounded-lg border border-white/10 px-4 text-xs font-bold text-slate-400">Cancel</button>
              <button type="submit" disabled={saving || !canManageJobs} className="h-9 rounded-lg bg-cyan-600 px-5 text-xs font-black text-white disabled:opacity-50">{saving ? 'Saving...' : 'Save requirement'}</button>
            </div>
          </form>
        </GlassCard>
      )}

      <GlassCard className="flex items-center gap-3 px-4 py-3">
        <Search size={15} className="text-slate-500" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by role, department, or requirement..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-600" />
        <button onClick={() => { if (selectedOrganizationId) { setLoading(true); void loadJobs(selectedOrganizationId); } }} disabled={loading} className="text-slate-500 hover:text-white disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
      </GlassCard>

      {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300">{error}</p>}

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading job requirements...</div>
      ) : filteredJobs.length === 0 ? (
        <GlassCard className="flex flex-col items-center justify-center py-12 text-center">
          <ClipboardList size={28} className="mb-3 text-slate-700" />
          <p className="text-xs font-bold text-slate-300">No job requirements yet</p>
          <p className="mt-1 text-[10px] text-slate-600">Add the first role and its required profile.</p>
        </GlassCard>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filteredJobs.map((job) => (
            <GlassCard key={job.id} className="space-y-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-white">{job.title}</h3>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">{job.department || 'Unassigned department'}</p>
                </div>
                <span className={`rounded-md border px-2 py-1 text-[9px] font-black uppercase tracking-widest ${job.status === 'open' ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-400' : job.status === 'paused' ? 'border-amber-500/20 bg-amber-500/5 text-amber-300' : 'border-white/10 text-slate-500'}`}>{job.status}</span>
              </div>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-400">{job.requirements || 'No profile requirements added.'}</p>
              {canManageJobs && ['open', 'paused'].includes(job.status) && (
                <div className="flex justify-end border-t border-white/5 pt-3">
                  <button onClick={() => void toggleStatus(job)} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 hover:text-white">
                    {job.status === 'open' ? <PauseCircle size={13} /> : <PlayCircle size={13} />}
                    {job.status === 'open' ? 'Pause role' : 'Reopen role'}
                  </button>
                </div>
              )}
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
