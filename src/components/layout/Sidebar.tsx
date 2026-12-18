import { Link, useLocation } from 'wouter';
import { 
  LayoutDashboard, Users, FileCheck2, Settings, UploadCloud, 
  ShieldCheck, Briefcase, PhoneCall
} from 'lucide-react';

export function Sidebar() {
  const [location] = useLocation();

  const items = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Candidates', path: '/candidates', icon: Users },
    { name: 'CV Intake', path: '/cv-intake', icon: UploadCloud },
    { name: 'Call Center', path: '/call-center', icon: PhoneCall },
    { name: 'Jobs Catalog', path: '/jobs', icon: Briefcase },
    { name: 'Onboarding Bridge', path: '/bridge', icon: FileCheck2 },
    { name: 'Sally Settings', path: '/settings', icon: Settings },
  ];

  return (
    <aside className="w-64 h-screen bg-[#0F0F0F] border-r border-white/5 flex flex-col shrink-0 z-10">
      <div className="p-6 border-b border-white/5 flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shadow-inner">
          <span className="text-cyan-400 font-black text-sm tracking-wider">REC</span>
        </div>
        <div>
          <h1 className="text-sm font-black text-white tracking-tight uppercase">Recruit Hub</h1>
          <p className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">Command Module</p>
        </div>
      </div>

      <nav className="flex-1 py-6 px-4 space-y-1.5">
        {items.map((item) => {
          const isActive = location === item.path;
          const Icon = item.icon;
          
          return (
            <Link key={item.path} href={item.path}>
              <a className={`flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all tracking-wide ${
                isActive 
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-sm' 
                  : 'text-slate-400 hover:bg-white/[0.02] hover:text-slate-200 border border-transparent'
              }`}>
                <Icon size={15} className={isActive ? 'text-cyan-400' : 'text-slate-500'} />
                {item.name}
              </a>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/5 bg-black/15 mt-auto">
        <div className="text-[9px] uppercase tracking-widest text-slate-600 font-black">Omega Network</div>
        <div className="flex items-center gap-2 mt-1.5 bg-[#0D0E10] border border-emerald-500/10 rounded-lg px-2.5 py-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.4)]" />
          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1 tracking-wider"><ShieldCheck size={10} /> STABLE BRIDGE</span>
        </div>
      </div>
    </aside>
  );
}
