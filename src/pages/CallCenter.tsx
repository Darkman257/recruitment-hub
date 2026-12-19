import { useCallback, useState, useEffect } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { supabase } from '@/lib/supabase';
import type { Candidate, CandidateStatus, CallStatus } from '@/types/recruitment.types';
import { 
  Phone, MessageCircle, UserCheck, Calendar, 
  Clock, AlertCircle, Search, ChevronRight, Activity, 
  Database, RefreshCw, FileText, Smartphone, ShieldCheck, ShieldAlert
} from 'lucide-react';
import { CandidateCvCover } from '@/components/recruitment/CandidateCvCover';
// Compliance guards available but unused in current manual override logic
// import { evaluateRecruitmentAction } from '@/compliance/complianceGuards';

type OperationalStatus = 'New' | 'Contacted' | 'No Answer' | 'Follow Up' | 'Interview Scheduled' | 'Accepted' | 'Rejected';

export default function CallCenter() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<OperationalStatus | 'All'>('All');
  const [loading, setLoading] = useState(true);
  const [isDbReady, setIsDbReady] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [isQueued, setIsQueued] = useState(false);
  const [checkingQueue, setCheckingQueue] = useState(false);
  const [queueMessage, setQueueMessage] = useState<{ type: 'success' | 'error' | 'info', text: string } | null>(null);
  
  // Form States for drawer
  const [callNotes, setCallNotes] = useState('');
  const [interviewDate, setInterviewDate] = useState('');
  const [phoneOverride, setPhoneOverride] = useState('');
  const [isCvCoverOpen, setIsCvCoverOpen] = useState(false);

  const handleCopySummary = () => {
    if (!selectedCandidate) return;
    
    const f = (val: unknown): string => {
      if (val === null || val === undefined) return "غير متاح";
      const s = String(val).trim();
      if (s === "" || s.toLowerCase() === "nan" || s.toLowerCase() === "undefined" || s.toLowerCase() === "null" || s === "—") {
        return "غير متاح";
      }
      return s;
    };

    const text = `البيانات الشخصية:
الاسم: ${f(selectedCandidate.full_name)}
بيانات التواصل: تليفون: ${f(selectedCandidate.phone)} | إيميل: ${f(selectedCandidate.email)}
المسمى الوظيفي: ${f(selectedCandidate.target_role)}

الملخص المهني:
الخبرة: ${f(selectedCandidate.years_exp)}
التخصص: ${f(selectedCandidate.target_role)}
المهارات: ${f(selectedCandidate.software_skills)}

التعليم والمهارات:
المؤهل: ${f(selectedCandidate.education)}

بيانات التوظيف الداخلية:
أولوية الاتصال: ${f(selectedCandidate.call_priority)}
قرار التوظيف الحالي: ${f(selectedCandidate.decision || selectedCandidate.status)}
ملف المصدر: ${f(selectedCandidate.source_file || selectedCandidate.source)}`;

    navigator.clipboard.writeText(text)
      .then(() => {
        alert("تم نسخ الملخص بنجاح!");
      })
      .catch((err) => {
        console.error("Failed to copy:", err);
      });
  };

  const handlePrint = () => {
    window.print();
  };

  const checkSupabaseConfig = () => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
    return url && key && !url.includes('your-supabase') && !url.includes('placeholder');
  };

  const fetchCandidates = useCallback(async () => {
    try {
      
      if (!checkSupabaseConfig()) {
        setIsDbReady(false);
        setLoading(false);
        return;
      }

      const { data, error: sbError } = await supabase
        .from('recruitment_candidates')
        .select('*')
        .order('created_at', { ascending: false });

      if (sbError) {
        console.error('Supabase query error:', sbError);
        // Distinguish between auth/network configuration errors
        if (sbError.code === 'PGRST116' || sbError.message?.includes('fetch')) {
          setIsDbReady(false);
        }
        return;
      }

      setIsDbReady(true);
      setCandidates(data || []);
    } catch (err: unknown) {
      console.error('Fatal operational crash:', err);
      setIsDbReady(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchCandidates);
  }, [fetchCandidates]);

  const checkQueueStatus = async (candidateId: string) => {
    try {
      setCheckingQueue(true);
      const { data, error } = await supabase
        .from('recruitment_onboarding_queue')
        .select('id')
        .eq('candidate_id', candidateId)
        .maybeSingle();

      if (error) throw error;
      setIsQueued(!!data);
    } catch (err) {
      console.error('Queue check failure:', err);
    } finally {
      setCheckingQueue(false);
    }
  };

  const selectCandidate = (candidate: Candidate) => {
    setSelectedCandidate(candidate);
    setCallNotes(candidate.notes || '');
    setPhoneOverride(candidate.phone || '');
    setInterviewDate('');
    setQueueMessage(null);
    void checkQueueStatus(candidate.id);
  };

  const getOperationalStatus = (cand: Candidate): OperationalStatus => {
    if (cand.status === 'accepted') return 'Accepted';
    if (cand.status === 'rejected') return 'Rejected';
    if (cand.status === 'interviewing') return 'Interview Scheduled';
    if (cand.call_status === 'no_answer') return 'No Answer';
    if (cand.call_status === 'ready_for_followup') return 'Follow Up';
    if (cand.call_status === 'connected') return 'Contacted';
    return 'New';
  };

  const mapStatusToDb = (opStatus: OperationalStatus): { status: CandidateStatus; call_status: CallStatus } => {
    switch (opStatus) {
      case 'New':
        return { status: 'screening', call_status: 'pending' };
      case 'Contacted':
        return { status: 'screening', call_status: 'connected' };
      case 'No Answer':
        return { status: 'screening', call_status: 'no_answer' };
      case 'Follow Up':
        return { status: 'screening', call_status: 'ready_for_followup' };
      case 'Interview Scheduled':
        return { status: 'interviewing', call_status: 'connected' };
      case 'Accepted':
        return { status: 'accepted', call_status: 'connected' };
      case 'Rejected':
        return { status: 'rejected', call_status: 'connected' };
    }
  };

  const updateCandidate = async (opStatus: OperationalStatus) => {
    if (!selectedCandidate) return;
    try {
      setUpdating(true);
      const { status, call_status } = mapStatusToDb(opStatus);
      
      const updatePayload: Partial<Candidate> = {
        status,
        call_status,
        notes: callNotes,
        phone: phoneOverride.trim() || null,
        updated_at: new Date().toISOString()
      };

      const { data, error: patchErr } = await supabase
        .from('recruitment_candidates')
        .update(updatePayload)
        .eq('id', selectedCandidate.id)
        .select()
        .single();

      if (patchErr) throw patchErr;

      // The candidate record is already persisted. Reflect it locally before writing
      // supplemental records so a later logging failure is never misreported as a rollback.
      const updatedCand = data as Candidate;
      setCandidates(prev => prev.map(c => c.id === updatedCand.id ? updatedCand : c));
      setSelectedCandidate(updatedCand);

      // Supplemental records are checked explicitly; the candidate update remains saved
      // if either insert fails, and the operator receives an accurate partial-success message.
      if (opStatus === 'Interview Scheduled' && interviewDate) {
        const { error: interviewError } = await supabase
          .from('recruitment_interviews')
          .insert({
            candidate_id: selectedCandidate.id,
            interview_date: new Date(interviewDate).toISOString(),
            type: 'hr',
            status: 'scheduled',
            feedback: 'Scheduled via Recruitment Hub Call Center'
          });
        if (interviewError) {
          throw new Error('Candidate status saved, but interview record failed: ' + interviewError.message);
        }
      }

      const { error: callLogError } = await supabase
        .from('recruitment_call_logs')
        .insert({
          candidate_id: selectedCandidate.id,
          outcome: opStatus,
          notes: callNotes
        });
      if (callLogError) {
        throw new Error('Candidate status saved, but call log failed: ' + callLogError.message);
      }
      
      // Clean up transient fields
      setInterviewDate('');
    } catch (err: unknown) {
      alert(`Action Failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUpdating(false);
    }
  };

  const sendToOnboarding = async () => {
    if (!selectedCandidate) return;

    // 1. Validation
    if (selectedCandidate.status !== 'accepted') {
      setQueueMessage({ type: 'error', text: 'Candidate must be Accepted first.' });
      return;
    }

    if (!selectedCandidate.full_name) {
      setQueueMessage({ type: 'error', text: 'Missing required data: Full Name is mandatory. Phone can be added later.' });
      return;
    }

    try {
      setUpdating(true);
      setQueueMessage(null);

      // 2. Duplicate Protection (Re-verify)
      const { data: existing, error: lookupError } = await supabase
        .from('recruitment_onboarding_queue')
        .select('id')
        .eq('candidate_id', selectedCandidate.id)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (existing) {
        setIsQueued(true);
        setQueueMessage({ type: 'info', text: 'Candidate already exists in the Omega Onboarding Queue.' });
        return;
      }

      // 3. Construct Payload
      const payload = {
        candidate_id: selectedCandidate.id,
        full_name: selectedCandidate.full_name,
        phone: phoneOverride.trim() || null,
        email: selectedCandidate.email || null,
        job_title: selectedCandidate.target_role || 'Unspecified',
        status: selectedCandidate.status,
        source: "recruitment_hub",
        queued_at: new Date().toISOString(),
        notes: callNotes,
        summary: selectedCandidate.summary || null
      };

      // 4. Insert
      const { error: insertErr } = await supabase
        .from('recruitment_onboarding_queue')
        .insert({
          candidate_id: selectedCandidate.id,
          mapped_payload: payload,
          onboarding_status: 'pending_omega_review',
          is_approved: false
        });

      if (insertErr) throw insertErr;

      setIsQueued(true);

      // Queue insertion is authoritative. A secondary audit-log failure must not
      // tell the operator that the already-created Omega handoff failed.
      const { error: transferLogError } = await supabase
        .from('recruitment_call_logs')
        .insert({
          candidate_id: selectedCandidate.id,
          outcome: 'Transferred to Onboarding',
          notes: 'Accepted candidate bridge triggered successfully.'
        });

      setQueueMessage({
        type: 'success',
        text: transferLogError
          ? 'Candidate queued for Omega review. Transfer audit log could not be saved.'
          : 'Successfully queued for Omega Onboarding.'
      });

    } catch (err: unknown) {
      setQueueMessage({ type: 'error', text: `Transfer Failed: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setUpdating(false);
    }
  };

  const getWhatsAppLink = (phone: string | null | undefined, name: string) => {
    if (!phone?.trim()) return '';
    // Clean and format Egyptian number
    let cleanNum = phone.replace(/\D/g, '');
    if (cleanNum.endsWith('.0')) cleanNum = cleanNum.substring(0, cleanNum.length - 2);
    
    if (cleanNum.startsWith('01') && cleanNum.length === 11) {
      cleanNum = '2' + cleanNum;
    } else if (cleanNum.startsWith('1') && cleanNum.length === 10) {
      cleanNum = '20' + cleanNum;
    } else if (cleanNum.startsWith('00')) {
      cleanNum = cleanNum.substring(2);
    }

    const message = `أهلاً بحضرتك يا أ/ ${name}، مع حضرتك محمد خيري من شركة Omega Technical Contracting. وصلنا الـ CV الخاص بحضرتك بخصوص الفرصة المتاحة، وحابب أراجع مع حضرتك بعض التفاصيل لمقابلة العمل. هل حضرتك متاح لمكالمة؟`;
    return `https://wa.me/${cleanNum}?text=${encodeURIComponent(message)}`;
  };

  const getBadgeStyles = (status: OperationalStatus) => {
    switch (status) {
      case 'Accepted': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'Rejected': return 'bg-red-500/10 text-red-400 border-red-500/20';
      case 'Interview Scheduled': return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 'No Answer': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'Follow Up': return 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20';
      case 'Contacted': return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
      default: return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  // Filter Logic
  const filteredCandidates = candidates.filter(cand => {
    const opStatus = getOperationalStatus(cand);
    const matchesSearch = 
      cand.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (cand.phone ?? '').includes(searchTerm) ||
      (cand.email && cand.email.toLowerCase().includes(searchTerm.toLowerCase()));
    
    const matchesFilter = statusFilter === 'All' || opStatus === statusFilter;
    
    return matchesSearch && matchesFilter;
  });

  // Data pipeline connection fallback state
  if (!isDbReady) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <div className="h-16 w-16 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-6 animate-pulse">
          <Database size={28} />
        </div>
        <h2 className="text-lg font-black uppercase tracking-wider text-white">Data Pipeline Connection Pending</h2>
        <p className="text-xs text-slate-500 mt-3 max-w-md leading-relaxed">
          The Recruitment Hub environment keys (`VITE_SUPABASE_URL`) are not configured or unreachable. Call Center outreach telemetry is currently offline.
        </p>
        <button 
          onClick={() => { setLoading(true); void fetchCandidates(); }}
          className="mt-8 h-9 px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-2 transition-all"
        >
          <RefreshCw size={12} /> Reconnect Console
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 h-[calc(100vh-10rem)] flex flex-col">
      {/* Top Utility Header */}
      <div className="flex justify-between items-center shrink-0">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
            <Activity className="text-cyan-400" size={20} /> OUTREACH CALL CENTER
          </h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest font-bold flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-500" /> 
            Operator Dashboard v1.0.0
          </p>
        </div>
      </div>

      {/* Control Board */}
      <GlassCard className="p-4 shrink-0 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex-1 flex items-center gap-3 w-full">
          <Search size={15} className="text-slate-600" />
          <input 
            type="text" 
            placeholder="SEARCH CANDIDATE REGISTRY BY NAME OR MOBILE..." 
            className="bg-transparent border-none outline-none text-xs font-bold uppercase tracking-wider placeholder-slate-700 text-white w-full"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="h-8 w-px bg-white/5 hidden md:block" />

        <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto pb-2 md:pb-0">
          {(['All', 'New', 'Contacted', 'No Answer', 'Follow Up', 'Interview Scheduled', 'Accepted', 'Rejected'] as const).map((stat) => (
            <button
              key={stat}
              onClick={() => setStatusFilter(stat)}
              className={`h-7 px-3 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all border ${
                statusFilter === stat 
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' 
                  : 'border-transparent hover:bg-white/5 text-slate-500'
              }`}
            >
              {stat}
            </button>
          ))}
        </div>
      </GlassCard>

      {/* Dual-Pane Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row gap-6 overflow-hidden min-h-0">
        
        {/* Left: Main Ledger Grid */}
        <GlassCard className="flex-1 flex flex-col p-0 overflow-hidden">
          <div className="border-b border-white/5 px-5 py-4 bg-white/[0.01] flex items-center justify-between shrink-0">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-2">
              <Smartphone size={12} /> Core Dispatch Queue
            </h3>
            <span className="text-[10px] font-bold bg-white/5 border border-white/5 rounded-md px-2 py-0.5 text-slate-400">
              {filteredCandidates.length} records
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/5">
            {loading ? (
              <div className="h-40 flex items-center justify-center text-xs font-bold tracking-wider text-slate-500 uppercase animate-pulse">
                Loading telemetry vectors...
              </div>
            ) : filteredCandidates.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-center p-6 text-slate-600">
                <AlertCircle size={20} className="mb-2 text-slate-700" />
                <p className="text-xs font-bold uppercase tracking-widest">Empty Roster Matrix</p>
                <p className="text-[10px] mt-1 text-slate-600 uppercase">No items matching active filters.</p>
              </div>
            ) : (
              filteredCandidates.map(cand => {
                const opStatus = getOperationalStatus(cand);
                const isSelected = selectedCandidate?.id === cand.id;
                
                return (
                  <div 
                    key={cand.id}
                    onClick={() => selectCandidate(cand)}
                    className={`px-5 py-3.5 flex items-center justify-between cursor-pointer transition-all group ${
                      isSelected 
                        ? 'bg-cyan-500/[0.03] border-l-2 border-cyan-500' 
                        : 'hover:bg-white/[0.01] border-l-2 border-transparent'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className={`text-xs font-black truncate tracking-wide ${isSelected ? 'text-cyan-400' : 'text-white'}`}>
                          {cand.full_name}
                        </p>
                        <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md border tracking-wider leading-none ${getBadgeStyles(opStatus)}`}>
                          {opStatus}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <span className="flex items-center gap-1 font-mono text-slate-400">
                          <Phone size={10} /> {cand.phone || '— NO PHONE —'}
                        </span>
                        {cand.screening_score > 0 && (
                          <span className="text-slate-600">
                            Score: {cand.screening_score}/100
                          </span>
                        )}
                      </div>
                    </div>
                    
                    <ChevronRight size={14} className={`text-slate-600 transition-all group-hover:text-slate-400 group-hover:translate-x-0.5 ${isSelected ? 'text-cyan-500 translate-x-0.5' : ''}`} />
                  </div>
                );
              })
            )}
          </div>
        </GlassCard>

        {/* Right: Dossier Control Drawer */}
        <GlassCard className="w-full lg:w-[420px] p-0 overflow-hidden border-white/10 shadow-xl flex flex-col bg-[#0C0D0E]/80 shrink-0">
          {selectedCandidate ? (
            <>
              {/* Drawer Header */}
              <div className="border-b border-white/5 px-6 py-5 bg-white/[0.01] shrink-0">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white uppercase tracking-wide mb-1">
                      {selectedCandidate.full_name}
                    </h3>
                    <div className="flex items-center gap-3">
                      <p className="text-[10px] font-bold text-cyan-500/80 font-mono flex items-center gap-1">
                        ID: {selectedCandidate.id.substring(0, 8).toUpperCase()}
                      </p>
                      <div className="flex items-center gap-1 bg-white/[0.03] px-1.5 py-0.5 rounded border border-white/10">
                        <ShieldCheck size={10} className="text-emerald-500" />
                        <span className="text-[8px] font-black text-slate-400 uppercase tracking-tighter">Compliance Guard Active</span>
                      </div>
                    </div>
                  </div>
                  {selectedCandidate.status === 'accepted' && (
                    <span className="text-[9px] font-black uppercase bg-emerald-500 text-black px-2 py-1 rounded-md animate-pulse tracking-widest">
                      Ready for Omega Transfer
                    </span>
                  )}
                </div>
              </div>

              {/* Drawer Body (Scrollable) */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* Contact Utilities Row */}
                <div className="grid grid-cols-2 gap-3 shrink-0">
                  <a 
                    href={phoneOverride.trim() ? `tel:${phoneOverride.trim()}` : undefined}
                    className="h-10 border border-white/5 bg-white/[0.02] hover:bg-cyan-600/10 hover:border-cyan-500/30 rounded-xl flex items-center justify-center gap-2 text-xs font-black text-slate-300 tracking-widest uppercase transition-all cursor-pointer"
                  >
                    <Phone size={14} className="text-cyan-400" /> Voice Call
                  </a>
                  <a 
                    href={getWhatsAppLink(phoneOverride, selectedCandidate.full_name) || undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="h-10 bg-emerald-600/10 hover:bg-emerald-600 border border-emerald-500/20 text-emerald-400 hover:text-white rounded-xl flex items-center justify-center gap-2 text-xs font-black tracking-widest uppercase transition-all"
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </a>
                </div>

                {/* CV Cover View Trigger */}
                <button
                  onClick={() => setIsCvCoverOpen(true)}
                  className="w-full h-10 border border-cyan-500/30 bg-cyan-600/10 hover:bg-cyan-600 text-cyan-400 hover:text-white rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  title="View Candidate CV Cover"
                >
                  <FileText size={14} /> عرض C.V Cover
                </button>

                {/* Mobile Input Verification */}
                <div className="space-y-2">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1">
                    <Smartphone size={11} /> Valid Phone Number
                  </label>
                  <input 
                    type="text"
                    className="w-full h-9 rounded-lg border border-white/5 bg-black/20 px-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500/30"
                    value={phoneOverride}
                    onChange={(e) => setPhoneOverride(e.target.value)}
                  />
                </div>

                {/* Decision Outcome Node */}
                <div className="space-y-3">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1">
                    <Activity size={11} /> Record Outcome & Status
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={updating}
                      onClick={() => updateCandidate('No Answer')}
                      className="h-8 rounded-lg border border-amber-500/20 bg-amber-500/5 text-amber-400 hover:bg-amber-500 hover:text-black text-[10px] font-black tracking-widest uppercase transition-all disabled:opacity-50"
                    >
                      No Answer
                    </button>
                    <button
                      disabled={updating}
                      onClick={() => updateCandidate('Follow Up')}
                      className="h-8 rounded-lg border border-indigo-500/20 bg-indigo-500/5 text-indigo-400 hover:bg-indigo-500 hover:text-white text-[10px] font-black tracking-widest uppercase transition-all disabled:opacity-50"
                    >
                      Follow Up
                    </button>
                    <button
                      disabled={updating}
                      onClick={() => updateCandidate('Contacted')}
                      className="h-8 rounded-lg border border-blue-500/20 bg-blue-500/5 text-blue-400 hover:bg-blue-500 hover:text-white text-[10px] font-black tracking-widest uppercase transition-all disabled:opacity-50"
                    >
                      Contacted
                    </button>
                    <button
                      disabled={updating}
                      onClick={() => updateCandidate('Rejected')}
                      className="h-8 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 hover:bg-red-500 hover:text-white text-[10px] font-black tracking-widest uppercase transition-all disabled:opacity-50"
                    >
                      Rejected
                    </button>
                  </div>
                </div>

                {/* Interview Scheduler Block */}
                <div className="bg-white/[0.01] border border-white/5 rounded-xl p-4 space-y-3">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                    <Calendar size={11} className="text-cyan-400" /> Schedule Interview Node
                  </label>
                  <div className="flex items-center gap-2">
                    <input 
                      type="datetime-local"
                      className="flex-1 h-8 rounded-lg border border-white/10 bg-black/30 px-2.5 text-xs text-slate-300 focus:outline-none font-mono"
                      value={interviewDate}
                      onChange={(e) => setInterviewDate(e.target.value)}
                    />
                    <button
                      disabled={updating || !interviewDate}
                      onClick={() => updateCandidate('Interview Scheduled')}
                      className="h-8 px-3 bg-cyan-600 hover:bg-cyan-500 rounded-lg text-[10px] font-black tracking-widest uppercase text-white flex items-center gap-1 transition-all disabled:opacity-30"
                    >
                      <Clock size={12} /> Set
                    </button>
                  </div>
                </div>

                {/* Technical Notes Archive */}
                <div className="space-y-2">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1">
                    <FileText size={11} /> Operational Call Logs & Notes
                  </label>
                  <textarea 
                    rows={3}
                    placeholder="ENTER COMPLIANCE SUMMARY, TECH SCORES, SALARY EXPECTATION, OR CALL BEHAVIOR DETAILS..."
                    className="w-full rounded-xl border border-white/5 bg-black/20 p-3 text-xs font-bold text-slate-300 tracking-wide focus:outline-none focus:border-cyan-500/30 placeholder-slate-700"
                    value={callNotes}
                    onChange={(e) => setCallNotes(e.target.value)}
                  />
                </div>

                {/* Absolute Acceptance Command */}
                <div className="space-y-3 pt-2">
                  <button
                    disabled={updating}
                    onClick={() => updateCandidate('Accepted')}
                    className="w-full h-10 border border-emerald-500/30 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <UserCheck size={15} /> Approve Final Acceptance
                  </button>

                  {/* Omega Bridge Trigger */}
                  <div className="relative group/bridge">
                    <button
                      disabled={updating || checkingQueue || isQueued || selectedCandidate.status !== 'accepted'}
                      onClick={sendToOnboarding}
                      className={`w-full h-12 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex flex-col items-center justify-center gap-0.5 border ${
                        isQueued 
                          ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-400 cursor-default'
                          : selectedCandidate.status === 'accepted'
                            ? 'border-cyan-500/50 bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-950/20'
                            : 'border-white/5 bg-white/5 text-slate-500 cursor-not-allowed opacity-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {checkingQueue ? <RefreshCw size={14} className="animate-spin" /> : <Database size={14} />}
                        {isQueued ? 'In Omega Onboarding Queue' : 'Send to Omega Onboarding'}
                      </div>
                      {selectedCandidate.status !== 'accepted' && !isQueued && (
                        <span className="text-[8px] opacity-60">Accept candidate first</span>
                      )}
                    </button>
                    {selectedCandidate.status === 'accepted' && !isQueued && (
                      <div className="mt-2 flex items-start gap-1.5 px-2">
                        <ShieldAlert size={10} className="text-amber-500 shrink-0 mt-0.5" />
                        <p className="text-[8px] font-bold text-amber-500/80 uppercase leading-tight">
                          Transfer to Omega is Draft-Only. Manual validation in Omega Dashboard required to finalize staff record.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Bridge Feedback */}
                  {queueMessage && (
                    <div className={`p-3 rounded-xl border text-[10px] font-bold uppercase tracking-wider ${
                      queueMessage.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                      queueMessage.type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' :
                      'bg-cyan-500/10 border-cyan-500/20 text-cyan-400'
                    }`}>
                      {queueMessage.text}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-600">
              <div className="h-12 w-12 rounded-2xl border border-white/5 flex items-center justify-center bg-white/[0.01] text-slate-700 mb-4">
                <Activity size={18} />
              </div>
              <h3 className="text-[10px] font-black uppercase tracking-widest">Awaiting Dispatch Selection</h3>
              <p className="text-[9px] text-slate-700 uppercase mt-2 max-w-[180px] tracking-wider">
                Select an active candidate item from the queue to initialize outreach control protocols.
              </p>
            </div>
          )}
        </GlassCard>
      </div>

      {/* CV Cover Modal Overlay */}
      {isCvCoverOpen && selectedCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
          <GlassCard className="w-full max-w-4xl p-6 border border-white/10 shadow-2xl relative bg-[#0C0D0F]/95 max-h-[90vh] overflow-y-auto flex flex-col">
            <button 
              onClick={() => setIsCvCoverOpen(false)}
              className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors no-print"
            >
              <RefreshCw size={16} className="rotate-45" />
            </button>

            <div className="flex-1 overflow-y-auto pr-2 pb-4">
              <CandidateCvCover candidate={selectedCandidate} />
            </div>

            {/* Modal Actions */}
            <div className="border-t border-white/5 pt-4 mt-4 flex justify-end gap-3 shrink-0 no-print" dir="rtl">
              <button
                onClick={handleCopySummary}
                className="h-10 px-5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2"
              >
                نسخ الملخص (Copy)
              </button>
              <button
                onClick={handlePrint}
                className="h-10 px-5 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2"
              >
                طباعة (Print)
              </button>
              <button
                onClick={() => setIsCvCoverOpen(false)}
                className="h-10 px-5 bg-transparent hover:bg-white/5 text-slate-400 hover:text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
              >
                إغلاق (Close)
              </button>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
