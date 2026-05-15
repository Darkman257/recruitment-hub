import { useState, useEffect } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Users, Search, UserPlus, Database, RefreshCw, Phone, FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Candidate } from '@/types/recruitment.types';

export default function Candidates() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [isDbReady, setIsDbReady] = useState(true);

  const checkSupabaseConfig = () => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    return url && key && !url.includes('your-supabase') && !url.includes('placeholder');
  };

  const fetchCandidates = async () => {
    try {
      setLoading(true);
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
    } catch (err) {
      setIsDbReady(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCandidates();
  }, []);

  const filteredCandidates = candidates.filter(c => 
    c.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.phone.includes(searchTerm) ||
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

  return (
    <div className="space-y-6 flex flex-col h-[calc(100vh-10rem)]">
      <div className="flex justify-between items-center shrink-0">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
            <Users className="text-cyan-400" size={20} /> CANDIDATE LEDGER
          </h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest font-bold">Global Registry Vector & Archive</p>
        </div>
        <button 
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
            onClick={fetchCandidates}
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
                      <th className="px-6 py-4">Job Category</th>
                      <th className="px-6 py-4">Status Node</th>
                      <th className="px-6 py-4 text-right">Score</th>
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
                        <td className="px-6 py-4 text-right font-mono text-cyan-500/80">
                          {cand.screening_score > 0 ? `${cand.screening_score}` : '—'}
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
