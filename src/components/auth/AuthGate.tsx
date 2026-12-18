import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AuthGateProps {
  children: ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [session, setSession] = useState<Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']>(null);
  const [loading, setLoading] = useState(true);
  const [authorization, setAuthorization] = useState<{ userId: string; allowed: boolean } | null>(null);
  const authorized = session
    ? authorization?.userId === session.user.id ? authorization.allowed : null
    : null;
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    let active = true;
    const userId = session.user.id;
    supabase.rpc('is_nexus_owner').then(({ data, error: accessError }) => {
      if (!active) return;
      if (accessError) {
        setError(accessError.message);
        setAuthorization({ userId, allowed: false });
        return;
      }
      setAuthorization({ userId, allowed: data === true });
    });

    return () => {
      active = false;
    };
  }, [session]);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) setError(signInError.message);
    else {
      setSession(data.session);
      setPassword('');
    }
    setSubmitting(false);
  };

  const signOut = async () => {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  };

  if (loading || (session && authorized === null)) {
    return <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center text-xs font-bold tracking-widest text-slate-500">VERIFYING ACCESS...</div>;
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] text-slate-200 flex items-center justify-center p-5">
        <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101214] p-8 shadow-2xl">
          <div className="mb-7 flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl border border-cyan-500/30 bg-cyan-500/10 flex items-center justify-center text-cyan-400"><ShieldCheck size={22} /></div>
            <div>
              <h1 className="text-lg font-black tracking-tight text-white">RECRUITMENT HUB</h1>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Secure access</p>
            </div>
          </div>
          <form onSubmit={signIn} className="space-y-4">
            <label className="block space-y-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Email</span>
              <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-cyan-500/60" placeholder="admin@company.com" />
            </label>
            <label className="block space-y-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Password</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-cyan-500/60" placeholder="••••••••" />
            </label>
            {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300">{error}</p>}
            <button type="submit" disabled={submitting} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 text-xs font-black uppercase tracking-widest text-white transition hover:bg-cyan-500 disabled:opacity-50">
              <LogIn size={15} />{submitting ? 'Verifying...' : 'Sign in'}
            </button>
          </form>
          <p className="mt-5 text-[10px] leading-relaxed text-slate-500">Access is limited to provisioned Recruitment Hub accounts. New accounts must be created by the system administrator.</p>
        </section>
      </main>
    );
  }

  if (session && authorized === false) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] text-slate-200 flex items-center justify-center p-5">
        <section className="w-full max-w-md rounded-2xl border border-red-500/20 bg-[#101214] p-8 text-center shadow-2xl">
          <ShieldCheck size={28} className="mx-auto mb-4 text-red-400" />
          <h1 className="text-lg font-black text-white">ACCESS RESTRICTED</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">Your account is signed in, but it is not authorized for Recruitment Hub. Ask a Nexus administrator to grant access.</p>
          {error && <p role="alert" className="mt-3 text-[10px] text-red-300">{error}</p>}
          <button onClick={signOut} className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-4 text-xs font-bold text-slate-300 hover:bg-white/10">
            <LogOut size={14} /> Sign out
          </button>
        </section>
      </main>
    );
  }

  return (
    <>
      <div className="fixed bottom-4 right-4 z-[100]">
        <button onClick={signOut} className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#111315] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-white"><LogOut size={13} /> Sign out</button>
      </div>
      {children}
    </>
  );
}
