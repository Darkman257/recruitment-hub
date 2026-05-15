import { GlassCard } from '@/components/ui/GlassCard';
import { Users, Search, UserPlus } from 'lucide-react';

export default function Candidates() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white">CANDIDATE LEDGER</h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest">Global registry database and search vectors</p>
        </div>
        <button className="h-9 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold uppercase tracking-wide flex items-center gap-2 transition-all shadow-md shadow-cyan-900/10 border border-cyan-500/20">
          <UserPlus size={14} /> Add Candidate
        </button>
      </div>

      <GlassCard className="py-4 px-5 flex items-center gap-3">
        <Search size={14} className="text-slate-500 shrink-0" />
        <input 
          type="text" 
          placeholder="SEARCH BY NAME, PHONE, OR COMPLIANCE TAG..." 
          className="bg-transparent border-none text-xs font-bold uppercase tracking-wider outline-none placeholder-slate-600 text-slate-200 flex-1"
        />
      </GlassCard>

      <GlassCard className="min-h-[350px] flex flex-col items-center justify-center text-center">
        <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-4">
          <Users size={20} />
        </div>
        <h3 className="text-sm font-black uppercase text-white tracking-wider">Ready to Load Core Index</h3>
        <p className="text-xs text-slate-500 mt-2 max-w-xs">Awaiting manual insertion, Excel parsing, or live WhatsApp outreach syncing cycles.</p>
      </GlassCard>
    </div>
  );
}
