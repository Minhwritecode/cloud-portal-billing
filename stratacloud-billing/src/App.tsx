import { useEffect, useState, type FormEvent } from 'react';
import { useCallback } from 'react';
import { BarChart3, Boxes, Calculator, CalendarClock, Cloud, FileText, LogOut, Server, ShieldCheck } from 'lucide-react';
import { OpenStackView } from './components/OpenStackView';
import { BillingView } from './components/BillingView';
import { OverviewView } from './components/OverviewView';
import { InvoicesPaymentsView } from './components/InvoicesPaymentsView';
import { InventoryView } from './components/InventoryView';
import { ReportsView } from './components/ReportsView';
import { AutomationView } from './components/AutomationView';
import { api, ApiError, type Session } from './lib/portal';
import type { DashboardSnapshot } from './lib/types';
import type { Locale } from './lib/i18n';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'vm' | 'billing' | 'invoices' | 'inventory' | 'reports' | 'automation'>('overview');
  const [dashboard, setDashboard] = useState<DashboardSnapshot | null>(null);
  const [locale, setLocale] = useState<Locale>('vi');
  const [modal, setModal] = useState('');

  useEffect(() => {
    api<Session>('/session').then(setSession).catch(e => {
      if (!(e instanceof ApiError && e.status === 401)) setError(String(e));
    }).finally(() => setLoading(false));
  }, []);

  const refreshDashboard = useCallback(async () => {
    setDashboard(await api<DashboardSnapshot>('/dashboard'));
  }, []);
  useEffect(() => { if (session) refreshDashboard().catch(e => setError(String(e))); }, [session, refreshDashboard]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError('');
    try {
      setSession(await api<Session>('/login', Object.fromEntries(form.entries())));
      setTab('overview');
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
      <nav aria-label="Chức năng" className="flex flex-wrap gap-2 my-5">
        {([['overview','Tổng quan',BarChart3],['vm','Máy ảo',Server],['billing','Lịch sử phí',Calculator],['invoices','Hóa đơn & thanh toán',FileText],['inventory','Kho tài nguyên',Boxes],['reports','Báo cáo',CalendarClock],['automation','Tự động hóa',ShieldCheck]] as const).map(([key,label,Icon]) => <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}><Icon size={16}/>{label}</button>)}
        <button className="ml-auto" onClick={() => setLocale(locale === 'vi' ? 'en' : 'vi')}>{locale === 'vi' ? 'EN' : 'VI'}</button>
      </nav>
      {error && <p role="alert">{error}</p>}
      {dashboard && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Hóa đơn, kho, báo cáo và tự động hóa dùng dữ liệu mô phỏng theo project để trình diễn. Tạo VM và lịch sử phí lấy dữ liệu trực tiếp từ backend Flask/OpenStack.</p>}
      {tab === 'vm' && <OpenStackView/>}
      {tab === 'billing' && <BillingView/>}
      {dashboard && tab === 'overview' && <OverviewView data={dashboard} locale={locale} onNavigate={(next) => setTab(next === 'openstack' ? 'vm' : next)} onOpenTopUp={() => setModal('topup')}/>}
      {dashboard && tab === 'invoices' && <InvoicesPaymentsView data={dashboard} locale={locale} onRefresh={refreshDashboard} showGenerateModal={modal === 'invoice'} setShowGenerateModal={(v) => setModal(v ? 'invoice' : '')} showTopUpModal={modal === 'topup'} setShowTopUpModal={(v) => setModal(v ? 'topup' : '')}/>}
      {dashboard && tab === 'inventory' && <InventoryView data={dashboard} locale={locale} onRefresh={refreshDashboard} showAddModal={modal === 'inventory'} setShowAddModal={(v) => setModal(v ? 'inventory' : '')}/>}
      {dashboard && tab === 'reports' && <ReportsView data={dashboard} locale={locale} onRefresh={refreshDashboard} showCreateModal={modal === 'report'} setShowCreateModal={(v) => setModal(v ? 'report' : '')}/>}
      {dashboard && tab === 'automation' && <AutomationView data={dashboard} locale={locale} onRefresh={refreshDashboard}/>}
    </main>
  </div>;
}
