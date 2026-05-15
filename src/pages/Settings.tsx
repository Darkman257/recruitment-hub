import { GlassCard } from '@/components/ui/GlassCard';
import { Bot } from 'lucide-react';

export default function Settings() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black tracking-tight text-white">SYSTEM PREFERENCES</h2>
        <p className="text-xs text-slate-400 uppercase tracking-widest">Engine settings and database sync controllers</p>
      </div>

      <GlassCard className="max-w-2xl flex flex-col gap-6">
        <div className="flex items-center gap-3 border-b border-white/5 pb-4">
          <Bot className="text-cyan-400" size={20} />
          <div>
            <h3 className="text-sm font-bold text-white">Sally AI Module Status</h3>
            <p className="text-[10px] text-slate-500 font-medium">Agent configuration status across operational channels</p>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 bg-black/20 rounded-xl border border-white/5">
          <div>
            <p className="text-xs font-bold text-slate-200">WhatsApp Bridge Listening</p>
            <p className="text-[10px] text-slate-500 mt-0.5">Auto-intercepting inbound resumes from candidates</p>
          </div>
          <div className="h-5 w-10 rounded-full bg-slate-800 flex items-center p-0.5 cursor-not-allowed opacity-60">
            <div className="h-4 w-4 rounded-full bg-slate-600" />
          </div>
        </div>

        <div className="flex items-center justify-between p-4 bg-black/20 rounded-xl border border-white/5">
          <div>
            <p className="text-xs font-bold text-slate-200">AI Resume Summarization</p>
            <p className="text-[10px] text-slate-500 mt-0.5">Generate metadata vectors upon new ingestions</p>
          </div>
          <div className="h-5 w-10 rounded-full bg-cyan-950 flex items-center justify-end p-0.5 cursor-not-allowed opacity-60">
            <div className="h-4 w-4 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.4)]" />
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
