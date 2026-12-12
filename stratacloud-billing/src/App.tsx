import { useCallback, useEffect, useState } from 'react';
import { Activity, Layers3, BarChart3, Boxes, Calculator, CalendarClock, ChevronRight, FileText, Folder, LogOut, Menu, RefreshCw, Server, ShieldCheck, Tags, X } from 'lucide-react';
import { Brand } from './components/AccessView';
import { LandingPage } from './components/landing/LandingPage';
import { CatalogView, PricingView, UsageView } from './components/ResourceViews';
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


const pages = [
  ['overview', 'Tổng quan', BarChart3], ['vm', 'Máy ảo', Server], ['catalog', 'Danh mục OpenStack', Layers3], ['usage', 'Sử dụng tài nguyên', Activity],
  ['pricing', 'Bảng giá', Tags], ['billing', 'Lịch sử phí', Calculator], ['invoices', 'Hóa đơn & thanh toán', FileText],
  ['inventory', 'Kho tài nguyên', Boxes], ['reports', 'Báo cáo', CalendarClock], ['automation', 'Tự động hóa', ShieldCheck],
] as const;
type Tab = typeof pages[number][0];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Session>('/session').then(setSession).catch(e => {
      if (!(e instanceof ApiError && (e.status === 401 || e.status === 0 || e.status >= 500))) {
        setError(String(e));
      }
    }).finally(() => setChecking(false));
  }, []);
  if (checking) return <main className="sc-loading"><Brand/><p>Đang mở không gian làm việc…</p></main>;
  if (!session) return <LandingPage onLogin={setSession} initialError={error}/>;
  return <Workspace key={session.username} session={session} signOut={() => { setError(''); setSession(null); }}/>;
}

function Workspace({ session, signOut }: { session: Session; signOut: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [open, setOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardSnapshot | null>(null);
  const [locale, setLocale] = useState<Locale>('vi');
  const [modal, setModal] = useState('');
  const [error, setError] = useState('');
  const refreshDashboard = useCallback(async () => {
    try {
      setDashboard(await api<DashboardSnapshot>('/dashboard'));
      setError('');
    } catch (e) { setError(String(e)); }
  }, []);
  useEffect(() => {
    if (!['vm', 'catalog', 'usage', 'pricing', 'billing'].includes(tab)) void refreshDashboard();
  }, [refreshDashboard, tab]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    if (open) window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);
  async function logout() {
    try { await api('/logout', {}); signOut(); } catch (e) { setError(String(e)); }
  }
  const selected = pages.find(([key]) => key === tab)!;
  const demoFeatures = ['invoices', 'inventory', 'reports', 'automation'].includes(tab);
  return <div className="sc-shell">
    {open && <button className="sc-backdrop" aria-label="Đóng điều hướng" onClick={() => setOpen(false)}/>}
    <aside id="workspace-nav" className={open ? 'sc-sidebar is-open' : 'sc-sidebar'}>
      <div className="sc-brand-row"><Brand/><button className="sc-close" aria-label="Đóng menu" onClick={() => setOpen(false)}><X/></button></div>
      <div className="sc-project"><Folder size={19}/><div><small>PROJECT</small><b title={session.project}>{session.project}</b></div></div>
      <nav aria-label="Chức năng">{pages.map(([key,label,Icon]) => <button key={key} aria-pressed={tab === key}
        onClick={() => { setTab(key); setOpen(false); setModal(''); }}><Icon size={17}/>{label}</button>)}</nav>
      <div className="sc-account"><span className="sc-avatar">{session.username.slice(0,2).toUpperCase()}</span>
        <div><b>{session.username}</b><small>{session.pricingAdmin ? 'Quản trị bảng giá' : 'Khách hàng'}</small></div>
        <button onClick={logout} aria-label="Đăng xuất" title="Đăng xuất"><LogOut size={18}/></button></div>
    </aside>
    <div className="sc-main"><header className="sc-top">
      <div><button className="sc-menu" aria-controls="workspace-nav" aria-expanded={open} aria-label="Mở menu" onClick={() => setOpen(true)}><Menu/></button>
        <span>Workspace</span><ChevronRight size={14}/><b>{selected[1]}</b></div>
      <div><span className="sc-environment">{session.mode === 'real' ? 'OpenStack' : 'Mô phỏng'}</span>
        <button title="Làm mới tổng quan" aria-label="Làm mới tổng quan" onClick={refreshDashboard}><RefreshCw size={16}/></button>
        <button title="Ngôn ngữ báo cáo" onClick={() => setLocale(locale === 'vi' ? 'en' : 'vi')}>{locale === 'vi' ? 'EN' : 'VI'}</button></div>
    </header>
    <main className="sc-content">
      {error && <p role="alert">{error}</p>}
      {demoFeatures && <p className="sc-notice">{tab === 'invoices'
        ? 'Hóa đơn mới lấy từ sổ phí. Nạp ví và xác nhận thanh toán dùng tiền mô phỏng.'
        : 'Phân hệ mô phỏng theo project.'}</p>}
      {!dashboard && !error && !['vm','catalog','billing','pricing','usage'].includes(tab) && <p>Đang tải dữ liệu project…</p>}
      {tab === 'catalog' && <CatalogView/>}
      {tab === 'pricing' && <PricingView admin={session.pricingAdmin}/>}
      {tab === 'usage' && <UsageView/>}
      {tab === 'vm' && <OpenStackView/>}
      {tab === 'billing' && <BillingView/>}
      {dashboard && tab === 'overview' && <OverviewView data={dashboard} locale={locale} onNavigate={(next) => setTab(next === 'openstack' ? 'vm' : next)} onOpenTopUp={() => { setTab('invoices'); setModal('topup'); }}/>}
      {dashboard && tab === 'invoices' && <InvoicesPaymentsView data={dashboard} locale={locale} onRefresh={refreshDashboard} showGenerateModal={modal === 'invoice'} setShowGenerateModal={(v) => setModal(v ? 'invoice' : '')} showTopUpModal={modal === 'topup'} setShowTopUpModal={(v) => setModal(v ? 'topup' : '')}/>}
      {dashboard && tab === 'inventory' && <InventoryView data={dashboard} locale={locale} onRefresh={refreshDashboard} showAddModal={modal === 'inventory'} setShowAddModal={(v) => setModal(v ? 'inventory' : '')}/>}
      {dashboard && tab === 'reports' && <ReportsView data={dashboard} locale={locale} onRefresh={refreshDashboard} showCreateModal={modal === 'report'} setShowCreateModal={(v) => setModal(v ? 'report' : '')}/>}
      {dashboard && tab === 'automation' && <AutomationView data={dashboard} locale={locale} onRefresh={refreshDashboard}/>}
    </main></div>
  </div>;
}
