import { useCallback, useEffect, useState } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Users, Search, UserPlus, Database, RefreshCw, Phone, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Candidate } from '@/types/recruitment.types';

export default function Candidates() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [isDbReady, setIsDbReady] = useState(true);

  const checkSupabaseConfig = () => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
    return url && key && !url.includes('your-supabase') && !url.includes('placeholder');
  };

  const fetchCandidates = useCallback(async () => {
    try {
      if (!checkSupabaseConfig()) {
        setIsDbReady(false);
        return;
      }

      const { data, error } = await supabase
        .from('recruitment_candidates')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        setIsDbReady(false);
        return;
      }

      setIsDbReady(true);
      setCandidates(data || []);
    } catch {
      setIsDbReady(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchCandidates);
  }, [fetchCandidates]);

  const filteredCandidates = candidates.filter(c => 
    c.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (c.phone ?? '').includes(searchTerm) ||
    (c.email && c.email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const getBadgeStyles = (status: string) => {
    switch (status) {
      case 'accepted': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'rejected': return 'bg-red-500/10 text-red-400 border-red-500/20';
      case 'interviewing': return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      default: return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [consentCandidate, setConsentCandidate] = useState<Candidate | null>(null);
  const [consentStatus, setConsentStatus] = useState<'consented' | 'withdrawn' | 'pending' | 'unknown'>('consented');
  const [consentSource, setConsentSource] = useState('');
  const [consentNote, setConsentNote] = useState('');
  const [savingConsent, setSavingConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [consentNotice, setConsentNotice] = useState('');
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    source: 'DIRECT ENTRY'
  });

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) return;

    try {
      setIsRegistering(true);
      const { data, error } = await supabase
        .from('recruitment_candidates')
        .insert([{
          ...form,
          phone: form.phone.trim() || null,
          status: 'screening',
          call_status: 'pending',
          screening_score: 0
        }])
        .select()
        .single();

      if (error) throw error;

      setCandidates(prev => [data as Candidate, ...prev]);
      setIsModalOpen(false);
      setForm({ full_name: '', phone: '', email: '', source: 'DIRECT ENTRY' });
    } catch (err: unknown) {
      alert(`Registration Failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsRegistering(false);
    }
  };

  const handleConsentRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consentCandidate || !consentSource.trim() || !consentNote.trim()) return;

    setSavingConsent(true);
    setConsentError('');
    setConsentNotice('');
    const { error } = await supabase.rpc('record_recruitment_candidate_consent', {
      p_candidate_id: consentCandidate.id,
      p_new_status: consentStatus,
      p_source: consentSource.trim(),
      p_note: consentNote.trim(),
    });

    if (error) {
      setConsentError(error.message);
    } else {
      setConsentNotice(`Consent status recorded for ${consentCandidate.full_name}.`);
      setConsentCandidate(null);
      setConsentSource('');
      setConsentNote('');
      await fetchCandidates();
    }
    setSavingConsent(false);
  };

  return (
    <div className="space-y-6 flex flex-col h-[calc(100vh-10rem)]">
      {consentCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard className="relative w-full max-w-lg space-y-4 p-6">
            <button
              type="button"
              onClick={() => setConsentCandidate(null)}
              className="absolute right-4 top-4 text-slate-500 hover:text-white"
            >
              <RefreshCw size={16} className="rotate-45" />
            </button>
            <div>
              <h3 className="flex items-center gap-2 text-sm font-black text-white">
                <ShieldCheck size={17} className="text-cyan-400" /> Candidate sharing consent
              </h3>
              <p className="mt-1 text-xs text-slate-400">{consentCandidate.full_name}</p>
            </div>
            <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-[10px] leading-relaxed text-amber-300">
              Record only a real consent decision supported by the source you enter. This action creates an audit event and may make the profile visible to eligible company workspaces.
            </p>
            <form onSubmit={handleConsentRecord} className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Consent status</span>
                <select
                  value={consentStatus}
                  onChange={(event) => setConsentStatus(event.target.value as typeof consentStatus)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-xs text-white outline-none"
                >
                  <option value="consented">Consented to share</option>
                  <option value="withdrawn">Consent withdrawn</option>
                  <option value="pending">Pending confirmation</option>
                  <option value="unknown">Unknown / not confirmed</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Evidence source</span>
                <input
                  required
                  value={consentSource}
                  onChange={(event) => setConsentSource(event.target.value)}
                  placeholder="Signed form / candidate email / call reference"
                  className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-xs text-white outline-none focus:border-cyan-500/40"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Evidence note or reference</span>
                <textarea
                  required
                  rows={3}
                  value={consentNote}
                  onChange={(event) => setConsentNote(event.target.value)}
                  placeholder="Record when and how the candidate gave or withdrew consent. Do not enter sensitive details beyond the evidence reference."
                  className="w-full rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-white outline-none focus:border-cyan-500/40"
                />
              </label>
              {consentError && <p role="alert" className="text-xs text-red-300">{consentError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConsentCandidate(null)} className="h-9 rounded-lg border border-white/10 px-4 text-xs text-slate-400">Cancel</button>
                <button type="submit" disabled={savingConsent || !consentSource.trim() || !consentNote.trim()} className="h-9 rounded-lg bg-cyan-600 px-4 text-xs font-black text-white disabled:opacity-40">
                  {savingConsent ? 'Recording...' : 'Save consent record'}
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {consentNotice && <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">{consentNotice}</p>}

      {/* Registration Modal Overlay */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <GlassCard className="w-full max-w-md p-6 border-white/10 shadow-2xl relative">
            <button 
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
            >
              <RefreshCw size={16} className="rotate-45" />
            </button>

            <h3 className="text-lg font-black text-white uppercase tracking-wider mb-6 flex items-center gap-2">
              <UserPlus className="text-cyan-400" size={20} /> Register New Candidate
            </h3>

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Full Name</label>
                <input 
                  required
                  type="text" 
                  value={form.full_name}
                  onChange={e => setForm({...form, full_name: e.target.value})}
                  placeholder="LEGAL FULL NAME"
                  className="w-full h-10 bg-white/5 border border-white/10 rounded-xl px-4 text-xs font-bold text-white outline-none focus:border-cyan-500/50 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Contact Phone (Optional)</label>
                <input 
                  type="tel" 
                  value={form.phone}
                  onChange={e => setForm({...form, phone: e.target.value})}
                  placeholder="Optional — +20 1XX XXX XXXX"
                  className="w-full h-10 bg-white/5 border border-white/10 rounded-xl px-4 text-xs font-bold text-white outline-none focus:border-cyan-500/50 transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Email Address (Optional)</label>
                <input 
                  type="email" 
                  value={form.email}
                  onChange={e => setForm({...form, email: e.target.value})}
                  placeholder="CANDIDATE@DOMAIN.COM"
                  className="w-full h-10 bg-white/5 border border-white/10 rounded-xl px-4 text-xs font-bold text-white outline-none focus:border-cyan-500/50 transition-all"
                />
              </div>

              <div className="pt-4 flex flex-col gap-3">
                <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-xl flex gap-3 items-start">
                  <Database size={14} className="text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-[9px] font-bold text-amber-500/80 uppercase leading-tight">
                    Compliance: Profile registration is restricted to Recruitment registry. Candidate will not appear in Omega Staff until fully accepted and staged.
                  </p>
                </div>

                <button 
                  type="submit"
                  disabled={isRegistering}
                  className="w-full h-11 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isRegistering ? <RefreshCw size={14} className="animate-spin" /> : <UserPlus size={14} />}
                  Execute Registration
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      <div className="flex justify-between items-center shrink-0">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
            <Users className="text-cyan-400" size={20} /> CANDIDATE LEDGER
          </h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest font-bold">Global Registry Vector & Archive</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          disabled={!isDbReady}
          className="h-9 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all border border-cyan-500/20 disabled:opacity-50 shadow-md shadow-cyan-950/10 shrink-0"
        >
          <UserPlus size={14} /> Register Profile
        </button>
      </div>

      <GlassCard className="py-3 px-5 flex items-center gap-3 shrink-0">
        <Search size={14} className="text-slate-500 shrink-0" />
        <input 
          type="text" 
          placeholder="QUERY REGISTRY BY NAME, PHONE, OR SOURCE..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="bg-transparent border-none text-xs font-bold uppercase tracking-wider outline-none placeholder-slate-700 text-slate-200 flex-1"
        />
      </GlassCard>

      {!isDbReady ? (
        <GlassCard className="flex-1 flex flex-col items-center justify-center text-center min-h-[350px]">
          <div className="h-16 w-16 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-6 animate-pulse">
            <Database size={28} />
          </div>
          <h3 className="text-lg font-black uppercase text-white tracking-wider">Data Pipeline Connection Pending</h3>
          <p className="text-xs text-slate-500 mt-3 max-w-xs leading-relaxed">
            Centralized Ledger is decoupled from backend vectors. Supply active `.env` Supabase credentials to synchronize candidates.
          </p>
          <button 
            onClick={() => { setLoading(true); void fetchCandidates(); }}
            className="mt-8 h-9 px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-2 transition-all"
          >
            <RefreshCw size={12} /> Synchronize Registry
          </button>
        </GlassCard>
      ) : (
        <GlassCard className="flex-1 overflow-hidden flex flex-col p-0">
          <div className="flex-1 overflow-y-auto min-h-0">
            {loading ? (
              <div className="h-40 flex items-center justify-center text-xs font-bold tracking-widest text-slate-500 uppercase animate-pulse">
                Scanning Ledger Matrix...
              </div>
            ) : filteredCandidates.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-600">
                <FileSpreadsheet size={32} className="mb-4 text-slate-700" />
                <h4 className="text-xs font-black uppercase text-slate-400 tracking-widest">Null Index Result</h4>
                <p className="text-[10px] mt-1.5 text-slate-600 uppercase">No entries identified inside target candidate pool.</p>
              </div>
            ) : (
              <div className="w-full">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-[#0B0C0D] z-10 text-[9px] font-black uppercase tracking-widest text-slate-500 border-b border-white/5">
                    <tr>
                      <th className="px-6 py-4">Candidate Name</th>
                      <th className="px-6 py-4">Contact Mobile</th>
                      <th className="px-6 py-4">Source</th>
                      <th className="px-6 py-4">Status Node</th>
                      <th className="px-6 py-4">Sharing Consent</th>
                      <th className="px-6 py-4 text-right">Score</th>
                      <th className="px-6 py-4 text-right">Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-xs font-bold text-slate-300">
                    {filteredCandidates.map((cand) => (
                      <tr key={cand.id} className="hover:bg-white/[0.01] transition-colors group">
                        <td className="px-6 py-4 font-black text-white group-hover:text-cyan-400 transition-colors">
                          {cand.full_name}
                        </td>
                        <td className="px-6 py-4 font-mono text-slate-400 flex items-center gap-1.5">
                          <Phone size={10} className="text-slate-600" /> {cand.phone}
                        </td>
                        <td className="px-6 py-4 text-[10px] uppercase tracking-wider text-slate-500 font-black">
                          {cand.source || 'DIRECT ENTRY'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`text-[8px] font-black uppercase px-2 py-0.5 border rounded-md tracking-widest ${getBadgeStyles(cand.status)}`}>
                            {cand.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`rounded-md border px-2 py-0.5 text-[8px] font-black uppercase tracking-widest ${
                            cand.sharing_consent_status === 'consented'
                              ? 'border-emerald-500/20 text-emerald-300'
                              : cand.sharing_consent_status === 'withdrawn'
                                ? 'border-red-500/20 text-red-300'
                                : 'border-amber-500/20 text-amber-300'
                          }`}>
                            {cand.sharing_consent_status || 'unknown'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-mono text-cyan-500/80">
                          {cand.screening_score > 0 ? `${cand.screening_score}` : '—'}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setConsentCandidate(cand);
                              setConsentStatus(cand.sharing_consent_status || 'unknown');
                              setConsentSource('');
                              setConsentNote('');
                              setConsentError('');
                            }}
                            className="rounded-lg border border-cyan-500/20 px-2.5 py-1.5 text-[9px] font-bold text-cyan-300 hover:bg-cyan-500/10"
                          >
                            Manage consent
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
