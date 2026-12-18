import { useCallback, useEffect, useState } from 'react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LayoutDashboard, Users, RefreshCw, Database, PhoneCall, ArrowRight, FileCheck2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLocation } from 'wouter';

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const [stats, setStats] = useState({
    activePipeline: '—',
    screeningPending: '—',
    interviewsScheduled: '—',
    acceptedCandidates: '—',
    onboardingQueued: '—'
  });
  const [loading, setLoading] = useState(true);
  const [isDbReady, setIsDbReady] = useState(true);

  const checkSupabaseConfig = () => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    return url && key && !url.includes('your-supabase') && !url.includes('placeholder');
  };

  const fetchStats = useCallback(async () => {
    try {
      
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

      // 4. Accepted candidates
      const { count: acceptedCount, error: e4 } = await supabase
        .from('recruitment_candidates')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'accepted');

      // 5. Queued for Onboarding
      const { count: queuedCount, error: e5 } = await supabase
        .from('recruitment_onboarding_queue')
        .select('*', { count: 'exact', head: true });

      if (e1 || e2 || e3 || e4 || e5) {
        // Fallback to 0 if tables exist but request fails slightly or returns 0
        console.warn('Stat retrieval issue, some tables may be empty or RLS protected');
      }

      setIsDbReady(true);
      setStats({
        activePipeline: totalCount?.toString() || '0',
        screeningPending: screeningCount?.toString() || '0',
        interviewsScheduled: interviewCount?.toString() || '0',
        acceptedCandidates: acceptedCount?.toString() || '0',
        onboardingQueued: queuedCount?.toString() || '0'
      });
    } catch {
      setIsDbReady(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchStats);
  }, [fetchStats]);

  const statsConfig = [
    { title: 'Global Roster', value: stats.activePipeline, change: 'Total Database Index', icon: Users, col: 'text-cyan-400' },
    { title: 'Pending Outreach', value: stats.screeningPending, change: 'Requires Call Action', icon: PhoneCall, col: 'text-amber-400' },
    { title: 'Active Onboarding', value: stats.onboardingQueued, change: 'Bridge Staging Nodes', icon: FileCheck2, col: 'text-emerald-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black tracking-tight text-white uppercase">Recruitment Control Matrix</h2>
          <p className="text-xs text-slate-400 uppercase tracking-widest font-bold">Real-time system telemetry and pipeline aggregates</p>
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
            <GlassCard key={i} className="relative overflow-hidden group">
              <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-white/[0.01] to-transparent pointer-events-none" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest font-black">{stat.title}</p>
                  <p className="text-3xl font-black mt-1 text-white tabular-nums">
                    {loading ? <span className="animate-pulse">...</span> : stat.value}
                  </p>
                  <p className="text-[9px] text-slate-400 mt-2 flex items-center gap-1 uppercase tracking-wider font-bold">
                    <span className="h-1 w-1 rounded-full bg-cyan-500/50" /> {stat.change}
                  </p>
                </div>
                <div className={`h-10 w-10 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center ${stat.col} group-hover:scale-110 transition-transform`}>
                  <Icon size={16} />
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Call Center Module Card */}
        <GlassCard className="flex flex-col gap-6 p-6 border-cyan-500/10">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                <PhoneCall size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase text-white tracking-wider">Operational Call Center</h3>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">Active Outreach Control Unit</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Awaiting Screening</p>
              <p className="text-xl font-black text-white mt-1">{stats.screeningPending}</p>
            </div>
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Final Accepted</p>
              <p className="text-xl font-black text-emerald-400 mt-1">{stats.acceptedCandidates}</p>
            </div>
          </div>

          <button 
            onClick={() => setLocation('/call-center')}
            className="mt-2 w-full h-11 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-950/20 group"
          >
            Launch Outreach Console <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
          </button>
        </GlassCard>

        {/* System Summary / Status */}
        <GlassCard className="flex flex-col items-center justify-center text-center p-6 bg-black/20">
          {!isDbReady ? (
            <>
              <div className="h-14 w-14 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-6 animate-pulse">
                <Database size={24} />
              </div>
              <h3 className="text-sm font-black uppercase text-white tracking-wider">Telemetry Link Pending</h3>
              <p className="text-[11px] text-slate-500 mt-3 max-w-xs leading-relaxed uppercase font-bold tracking-wide">
                Central database sync is required to unlock full operational intelligence.
              </p>
              <button 
                onClick={() => { setLoading(true); void fetchStats(); }}
                className="mt-8 h-9 px-6 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-300 flex items-center gap-2 transition-all"
              >
                <RefreshCw size={12} /> Sync Global Matrix
              </button>
            </>
          ) : (
            <>
              <div className="h-14 w-14 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-6 shadow-[0_0_20px_rgba(16,185,129,0.1)]">
                <LayoutDashboard size={24} />
              </div>
              <h3 className="text-sm font-black uppercase text-white tracking-wider">Nexus Operational Layer Active</h3>
              <p className="text-[11px] text-slate-500 mt-3 max-w-xs leading-relaxed uppercase font-bold tracking-wide">
                System state is currently managing {stats.activePipeline} profiles with active bridge connectivity to Omega staging.
              </p>
            </>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
