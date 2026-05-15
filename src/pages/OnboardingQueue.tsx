import { GlassCard } from '@/components/ui/GlassCard';
import { FileCheck2, ShieldAlert } from 'lucide-react';

export default function OnboardingQueue() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black tracking-tight text-white">OMEGA ONBOARDING BRIDGE</h2>
        <p className="text-xs text-slate-400 uppercase tracking-widest">Staging container for candidates pending final system approval</p>
      </div>

      <div className="p-4 bg-amber-500/5 border border-amber-500/10 rounded-2xl flex items-start gap-3 max-w-2xl">
        <ShieldAlert size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-xs font-black text-amber-400 uppercase tracking-wide">Air-Gapped Handshake Protection Active</h4>
          <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">Candidates listed below are validated by Sally but WILL NOT enter Omega staff tables until authorized manually via the Omega Dashboard approval controller.</p>
        </div>
      </div>

      <GlassCard className="min-h-[300px] flex flex-col items-center justify-center text-center">
        <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-4">
          <FileCheck2 size={20} />
        </div>
        <h3 className="text-sm font-black uppercase text-white tracking-wider">Bridge Container Empty</h3>
        <p className="text-xs text-slate-500 mt-2 max-w-xs">No accepted candidates queued for Omega enrollment. Successfully approved candidates will show up here automatically.</p>
      </GlassCard>
    </div>
  );
}
