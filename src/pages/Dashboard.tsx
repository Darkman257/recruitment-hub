import { useState, useEffect } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LayoutDashboard, Users, FileUser, CalendarClock, RefreshCw, Database } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function Dashboard() {
  const [stats, setStats] = useState({
    activePipeline: '—',
    screeningPending: '—',
    interviewsScheduled: '—'
  });
  const [loading, setLoading] = useState(true);
  const [isDbReady, setIsDbReady] = useState(true);

  const checkSupabaseConfig = () => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    return url && key && !url.includes('your-supabase') && !url.includes('placeholder');
  };

  const fetchStats = async () => {
    try {
      setLoading(true);
      
      if (!checkSupabaseConfig()) {
        setIsDbReady(false);
        return;
      }

      // 1. Active pipeline count
      const { count: totalCount, error: e1 } = await supabase
        .from('recruitment_candidates')
        .select('*', { count: 'exact', head: true });

      // 2. Screening pending (screening status)
      const { count: screeningCount, error: e2 } = await supabase
        .from('recruitment_candidates')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'screening');

      // 3. Interviews scheduled
      const { count: interviewCount, error: e3 } = await supabase
        .from('recruitment_interviews')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'scheduled');

      if (e1 || e2 || e3) {
        setIsDbReady(false);
        return;
      }

      setIsDbReady(true);
      setStats({
        activePipeline: totalCount?.toString() || '0',
        screeningPending: screeningCount?.toString() || '0',
        interviewsScheduled: interviewCount?.toString() || '0'
      });
    } catch (err) {
      setIsDbReady(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const statsConfig = [
    { title: 'Active Pipeline', value: stats.activePipeline, change: 'Total Database Index', icon: Users, col: 'text-cyan-400' },
    { title: 'Screening Pending', value: stats.screeningPending, change: 'Requires Phone Action', icon: FileUser, col: 'text-indigo-400' },
    { title: 'Interviews Scheduled', value: stats.interviewsScheduled, change: 'Scheduled Nodes', icon: CalendarClock, col: 'text-emerald-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white">PIPELINE CONTROL MATRIX</h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest">Real-time system statistics and active candidate counts</p>
        </div>
        {!isDbReady && (
          <span className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest text-amber-400">
            <Database size={10} /> OFFLINE FALLBACK
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {statsConfig.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <GlassCard key={i} className="relative overflow-hidden">
              <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-white/[0.01] to-transparent pointer-events-none" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest font-black">{stat.title}</p>
                  <p className="text-3xl font-black mt-1 text-white">
                    {loading ? <span className="animate-pulse">...</span> : stat.value}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1 uppercase tracking-wider font-bold">{stat.change}</p>
                </div>
                <div className={`h-10 w-10 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center ${stat.col}`}>
                  <Icon size={16} />
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {!isDbReady ? (
        <GlassCard className="min-h-[300px] flex flex-col items-center justify-center text-center">
          <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-4 animate-pulse">
            <Database size={20} />
          </div>
          <h3 className="text-sm font-black uppercase text-white tracking-wider">Data Pipeline Connection Pending</h3>
          <p className="text-xs text-slate-500 mt-2 max-w-xs leading-relaxed">
            Supabase telemetry vectors are offline. Ensure your `.env` file defines valid credentials to unlock live analytic aggregates.
          </p>
          <button 
            onClick={fetchStats}
            className="mt-6 h-8 px-4 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-300 flex items-center gap-2 transition-all"
          >
            <RefreshCw size={10} /> Reconnect Stream
          </button>
        </GlassCard>
      ) : (
        <GlassCard className="min-h-[300px] flex flex-col items-center justify-center text-center">
          <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-4">
            <LayoutDashboard size={20} />
          </div>
          <h3 className="text-sm font-black uppercase text-white tracking-wider">Live Telemetry Active</h3>
          <p className="text-xs text-slate-500 mt-2 max-w-xs">
            Operational dashboard successfully ingested {stats.activePipeline} candidates and {stats.interviewsScheduled} scheduled events.
          </p>
        </GlassCard>
      )}
    </div>
  );
}
