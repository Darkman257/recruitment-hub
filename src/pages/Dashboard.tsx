import { GlassCard } from '@/components/ui/GlassCard';
import { LayoutDashboard, Users, FileUser, CalendarClock } from 'lucide-react';

export default function Dashboard() {
  const stats = [
    { title: 'Active Pipeline', value: '24', change: '+4 this week', icon: Users, col: 'text-cyan-400' },
    { title: 'Screening Pending', value: '12', change: '8 new resumes', icon: FileUser, col: 'text-indigo-400' },
    { title: 'Interviews Scheduled', value: '6', change: 'Next at 14:00', icon: CalendarClock, col: 'text-emerald-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black tracking-tight text-white">PIPELINE CONTROL MATRIX</h2>
        <p className="text-xs text-slate-400 uppercase tracking-widest">Real-time system statistics and active candidate counts</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <GlassCard key={i} className="relative overflow-hidden">
              <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-white/[0.01] to-transparent pointer-events-none" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest font-black">{stat.title}</p>
                  <p className="text-3xl font-black mt-1 text-white">{stat.value}</p>
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">{stat.change}</p>
                </div>
                <div className={`h-10 w-10 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center ${stat.col}`}>
                  <Icon size={16} />
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      <GlassCard className="min-h-[300px] flex flex-col items-center justify-center text-center">
        <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-4">
          <LayoutDashboard size={20} />
        </div>
        <h3 className="text-sm font-black uppercase text-white tracking-wider">Initializing Dashboard Core</h3>
        <p className="text-xs text-slate-500 mt-2 max-w-xs">Deploying unified telemetry stream. Standard charts and scheduling queues will load upon active data ingest.</p>
      </GlassCard>
    </div>
  );
}
