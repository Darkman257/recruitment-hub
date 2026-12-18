import { Route, Switch } from 'wouter';
import { Sidebar } from '@/components/layout/Sidebar';
import Dashboard from '@/pages/Dashboard';
import Candidates from '@/pages/Candidates';
import CallCenter from '@/pages/CallCenter';
import OnboardingQueue from '@/pages/OnboardingQueue';
import Settings from '@/pages/Settings';
import CvIntake from '@/pages/CvIntake';
import Jobs from '@/pages/Jobs';
import { Bell } from 'lucide-react';
import { AuthGate } from '@/components/auth/AuthGate';

function Header() {
  return (
    <header className="h-16 border-b border-white/5 bg-[#0F0F0F]/50 backdrop-blur-md flex items-center justify-between px-8 shrink-0 z-20 sticky top-0">
      <div className="flex items-center gap-4 text-xs font-bold">
        <div className="flex items-center gap-1.5 text-cyan-400 uppercase tracking-wider">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 animate-ping" />
          SYSTEM NODE: ACTIVE
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button className="h-8 w-8 rounded-lg border border-white/5 flex items-center justify-center text-slate-400 hover:bg-white/5 hover:text-slate-200 transition-all relative">
          <Bell size={15} />
          <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-cyan-500" />
        </button>
        
        <div className="h-8 w-px bg-white/5" />
        
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-xs font-black text-slate-400 shadow-sm">
            AD
          </div>
          <div className="hidden md:block text-left">
            <p className="text-xs font-black text-slate-300 tracking-tight">Admin Console</p>
            <p className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Global Director</p>
          </div>
        </div>
      </div>
    </header>
  );
}

function RecruitmentApp() {
  return (
    <div className="flex h-screen w-screen bg-[#0A0A0A] text-slate-200 overflow-hidden">
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-cyan-950/5 via-transparent to-transparent pointer-events-none z-0" />
      
      <Sidebar />

      <div className="flex-1 flex flex-col overflow-hidden relative z-10">
        <Header />
        
        <main className="flex-1 overflow-y-auto p-8 scroll-smooth">
          <div className="max-w-6xl mx-auto">
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/candidates" component={Candidates} />
              <Route path="/cv-intake" component={CvIntake} />
              <Route path="/jobs" component={Jobs} />
              <Route path="/call-center" component={CallCenter} />
              <Route path="/bridge" component={OnboardingQueue} />
              <Route path="/settings" component={Settings} />
              <Route>
                <div className="glass-card min-h-[300px] flex flex-col items-center justify-center text-center">
                  <h3 className="text-sm font-black uppercase text-slate-300">Node Unavailable</h3>
                  <p className="text-xs text-slate-500 mt-1">Selected telemetry vector is currently locked.</p>
                </div>
              </Route>
            </Switch>
          </div>
        </main>
      </div>
    </div>
  );
}


export default function App() {
  return (
    <AuthGate>
      <RecruitmentApp />
    </AuthGate>
  );
}
