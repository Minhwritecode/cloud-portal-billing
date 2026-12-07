import { useEffect, useState, type FormEvent } from 'react';
import { Calculator, Cloud, LogOut, Server } from 'lucide-react';
import { OpenStackView } from './components/OpenStackView';
import { BillingView } from './components/BillingView';
import { api, ApiError, type Session } from './lib/portal';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'vm' | 'billing'>('vm');

  useEffect(() => {
    api<Session>('/session').then(setSession).catch(e => {
      if (!(e instanceof ApiError && e.status === 401)) setError(String(e));
    }).finally(() => setLoading(false));
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError('');
    try {
      setSession(await api<Session>('/login', Object.fromEntries(form.entries())));
      setTab('vm');
    } catch (e) { setError(String(e)); }
    finally { setLoading(false); }
  }

  async function logout() {
    try { await api('/logout', {}); setSession(null); setError(''); }
    catch (e) { setError(String(e)); }
  }

  if (!session) return <main className="min-h-screen grid place-items-center p-5">
    <form onSubmit={login} className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-7 space-y-5">
      <Cloud className="text-blue-600" /><h1 className="text-2xl font-semibold">StrataCloud</h1>
      <label className="block">Tên đăng nhập<input name="username" autoComplete="username" required /></label>
      <label className="block">Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert">{error}</p>}<button className="primary" disabled={loading}>Đăng nhập</button>
    </form>
  </main>;
  return <div className="min-h-screen">
    <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
      <h1 className="font-bold text-xl inline-flex items-center gap-2"><Cloud className="text-blue-600"/> StrataCloud</h1>
      <div className="flex flex-wrap items-center gap-3 text-sm"><span>{session.username} · <b>{session.mode.toUpperCase()}</b></span>
        <button onClick={logout} className="flex items-center gap-1"><LogOut size={16}/>Đăng xuất</button></div>
    </header>
    <main className="max-w-7xl m-auto px-4 py-7 md:px-8">
      <p className="text-sm text-slate-600 break-all">Project · {session.project}</p>
      <nav aria-label="Chức năng" className="flex gap-2 my-5">
        <button aria-pressed={tab === 'vm'} onClick={() => setTab('vm')}><Server size={16}/> Máy ảo</button>
        <button aria-pressed={tab === 'billing'} onClick={() => setTab('billing')}><Calculator size={16}/> Lịch sử phí</button>
      </nav>
      {error && <p role="alert">{error}</p>}
      {tab === 'vm' ? <OpenStackView/> : <BillingView/>}
    </main>
  </div>;
}
