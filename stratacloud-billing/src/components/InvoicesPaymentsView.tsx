import { useEffect, useState, type FormEvent } from 'react';
import {
  CreditCard,
  Download,
  FileText,
  Plus,
  Printer,
  QrCode,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { api, ApiError } from '../lib/portal';
import { formatCsvReport } from '../lib/billingEngine';
import { formatDateOnly, formatMoney, formatShortDate } from '../lib/format';
import type { Locale } from '../lib/i18n';
import { translations } from '../lib/i18n';
import type { DashboardSnapshot, Invoice, PaymentGatewayProvider } from '../lib/types';

interface InvoicesPaymentsViewProps {
  data: DashboardSnapshot;
  locale: Locale;
  onRefresh: () => Promise<void>;
  showGenerateModal: boolean;
  setShowGenerateModal: (open: boolean) => void;
  showTopUpModal: boolean;
  setShowTopUpModal: (open: boolean) => void;
}

export function InvoicesPaymentsView({
  data,
  locale,
  onRefresh,
  showGenerateModal,
  setShowGenerateModal,
  showTopUpModal,
  setShowTopUpModal,
}: InvoicesPaymentsViewProps) {
  const t = translations[locale].invoices;
  const currency = data.policy.currency;
  const rate = data.policy.usdExchangeRate;

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'paid' | 'overdue'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [checkoutInvoice, setCheckoutInvoice] = useState<Invoice | null>(null);

  // Generate invoice form
  const [tenantName, setTenantName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [periodLabel, setPeriodLabel] = useState(() => new Date().toISOString().slice(0, 7));
  const [genError, setGenError] = useState<string | null>(null);

  // Payment checkout form
  const [provider, setProvider] = useState<PaymentGatewayProvider>('vnpay');
  const [payerAccount, setPayerAccount] = useState('Vietcombank ···· 4821');
  const [payError, setPayError] = useState<string | null>(null);
  const [payBusy, setPayBusy] = useState(false);

  // Top-up wallet form
  const [topUpError, setTopUpError] = useState('');
  const [topUpAmount, setTopUpAmount] = useState(10_000_000);
  const [topUpProvider, setTopUpProvider] = useState<PaymentGatewayProvider>('vnpay');
  const [topUpAccount, setTopUpAccount] = useState('Vietcombank ···· 4821');

  useEffect(() => {
    if (!showGenerateModal && !showTopUpModal && !checkoutInvoice && !selectedInvoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedInvoice) setSelectedInvoice(null);
      else if (checkoutInvoice && !payBusy) setCheckoutInvoice(null);
      else if (showTopUpModal) setShowTopUpModal(false);
      else if (showGenerateModal) setShowGenerateModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGenerateModal, showTopUpModal, checkoutInvoice, selectedInvoice, payBusy, setShowGenerateModal, setShowTopUpModal]);

  const filteredInvoices = data.invoices.filter((inv) => {
    if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.tenantName.toLowerCase().includes(q) ||
        inv.taxCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleGenerateInvoice(e: FormEvent) {
    e.preventDefault();
    if (!tenantName.trim() || !taxCode.trim() || !periodLabel.trim()) {
      setGenError(locale === 'vi' ? 'Vui lòng điền đủ thông tin doanh nghiệp và MST.' : 'Please fill all fields.');
      return;
    }
    setGenError(null);
    try {
      await api('/invoices/generate', { tenantName, taxCode, periodLabel });
      setShowGenerateModal(false);
      await onRefresh();
    } catch (e) { setGenError(String(e)); }
  }

  async function handlePayInvoice(e: FormEvent) {
    e.preventDefault();
    if (!checkoutInvoice) return;
    if (!payerAccount.trim()) {
      setPayError(locale === 'vi' ? 'Vui lòng nhập thông tin tài khoản thanh toán.' : 'Enter payer account reference.');
      return;
    }
    setPayError(null);
    setPayBusy(true);
    try {
      await api(`/invoices/${checkoutInvoice.id}/pay`, { provider, payerAccount });
      setCheckoutInvoice(null);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.message === 'INSUFFICIENT_BALANCE') {
        setPayError(
          locale === 'vi'
            ? 'Số dư trả trước không đủ để thanh toán hóa đơn này.'
            : 'Insufficient prepaid credit balance.',
        );
      } else {
        setPayError(String(err));
      }
    } finally {
      setPayBusy(false);
    }
  }

  async function handleTopUp(e: FormEvent) {
    e.preventDefault();
    const cleanAmount = Math.trunc(Number(topUpAmount));
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) return;
    setTopUpError('');
    try {
      await api('/wallet/topup', { amountVnd: cleanAmount, provider: topUpProvider, payerAccount: topUpAccount });
      setShowTopUpModal(false);
      await onRefresh();
    } catch (e) { setTopUpError(String(e)); }
  }

  function downloadInvoiceCsv(inv: Invoice) {
    const csv = formatCsvReport(
      ['InvoiceNumber', 'Tenant', 'TaxCode', 'Item', 'Category', 'Qty', 'Unit', 'UnitPriceVND', 'AmountVND'],
      inv.items.map((item) => [
        inv.invoiceNumber,
        inv.tenantName,
        inv.taxCode,
        item.description,
        item.category,
        item.quantity,
        item.unitLabel,
        item.unitPriceVnd,
        item.amountVnd,
      ])
    );
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const renderStatus = (status: Invoice['status']) => {
    if (status === 'paid') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t.statusPaid}
        </span>
      );
    }
    if (status === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="w-3.5 h-3.5" />
          {t.statusOverdue}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <Clock className="w-3.5 h-3.5" />
        {t.statusPending}
      </span>
    );
  };

  const providers: Array<{ id: PaymentGatewayProvider; label: string; hint: string }> = [
    { id: 'vnpay', label: 'VNPay QR', hint: 'QR ngân hàng nội địa 24/7' },
    { id: 'momo', label: 'MoMo Business', hint: 'Ví doanh nghiệp tức thì' },
    { id: 'stripe', label: 'Stripe Card', hint: 'Visa / Mastercard / Amex' },
    { id: 'vietqr', label: 'VietQR Napas', hint: 'Chuyển khoản liên ngân hàng' },
    {
      id: 'credit_balance',
      label: locale === 'vi' ? 'Số dư trả trước' : 'Prepaid Credit',
      hint: formatMoney(data.walletBalanceVnd, currency, rate),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {t.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            {t.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowTopUpModal(true)}
            className="px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {translations[locale].topbar.topUpWallet}
          </button>
          <button
            type="button"
            onClick={() => setShowGenerateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {translations[locale].topbar.generateInvoice}
          </button>
        </div>
      </div>

      {/* Filter Toolbar + Invoices Table */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start">
            {(['all', 'pending', 'paid', 'overdue'] as const).map((tab) => {
              const labelMap = {
                all: t.filterAll,
                pending: t.filterPending,
                paid: t.filterPaid,
                overdue: t.filterOverdue,
              };
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {labelMap[tab]}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {translations[locale].common.empty}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40 whitespace-nowrap">
                  <th className="py-3 px-6">{t.colInvNo}</th>
                  <th className="py-3 px-4">{t.colTenant}</th>
                  <th className="py-3 px-4">{t.colPeriod}</th>
                  <th className="py-3 px-4">{t.colDueDate}</th>
                  <th className="py-3 px-4 text-right">{t.colTotal}</th>
                  <th className="py-3 px-4">{t.colStatus}</th>
                  <th className="py-3 px-6 text-right">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-6 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {inv.invoiceNumber}
                      {!inv.source && <small>{locale === 'vi' ? 'Mẫu lưu từ bản trước' : 'Legacy demo'}</small>}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {inv.tenantName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        MST {inv.taxCode} · {inv.projectName}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {inv.periodLabel}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatDateOnly(inv.dueDate, locale)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatMoney(inv.totalVnd, currency, rate)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{renderStatus(inv.status)}</td>
                    <td className="py-3.5 px-6">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {t.viewDetail}
                        </button>
                        {inv.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayError(null);
                              setCheckoutInvoice(inv);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            {t.payNow}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment Gateway Settlement Log */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.gatewayHistoryTitle}
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.payments.map((tx) => (
            <div key={tx.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tx.transactionRef} · {tx.invoiceNumber}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="uppercase font-medium">{tx.provider}</span> · {tx.payerAccount} · {formatShortDate(tx.createdAt, locale)}
                </div>
              </div>
              <div className="font-mono tabular-nums text-right">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatMoney(tx.amountVnd, currency, rate)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {tx.settlementTimeMs}ms · {tx.status}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Generate Invoice Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.generateModalTitle}
            </h2>
            <form onSubmit={handleGenerateInvoice} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.fieldTenantName}
                </label>
                <input
                  type="text"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldTaxCode}
                  </label>
                  <input
                    type="text"
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldPeriod} (UTC)
                  </label>
                  <input
                    type="month" required
                    value={periodLabel}
                    onChange={(e) => setPeriodLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              {genError && <p className="text-xs text-red-600 dark:text-red-400">{genError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {translations[locale].openstack.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {translations[locale].topbar.generateInvoice}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Multi-Gateway Checkout Modal */}
      {checkoutInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t.checkoutTitle}
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {checkoutInvoice.invoiceNumber} · {checkoutInvoice.tenantName}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.colTotal}</div>
                <div className="text-lg font-semibold text-blue-600 dark:text-blue-400">
                  {formatMoney(checkoutInvoice.totalVnd, currency, rate)}
                </div>
              </div>
            </div>

            <form onSubmit={handlePayInvoice} className="mt-5 space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                  {t.chooseGateway}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {providers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProvider(p.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        provider === p.id
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-500'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {p.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{p.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              {(provider === 'vnpay' || provider === 'vietqr') && (
                <div className="flex items-center gap-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="p-2 bg-white rounded-lg border border-slate-200 shrink-0">
                    <QrCode className="w-12 h-12 text-slate-900" />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {provider === 'vnpay' ? 'VNPay QR Gateway' : 'VietQR Napas 24/7'}
                    </div>
                    <div className="font-mono">
                      Ref: {checkoutInvoice.invoiceNumber} · {formatMoney(checkoutInvoice.totalVnd, 'VND', rate)}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="payer-account-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.payerAccountLabel}
                </label>
                <input
                  id="payer-account-input"
                  type="text"
                  value={payerAccount}
                  onChange={(e) => setPayerAccount(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              {payError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{payError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckoutInvoice(null)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {translations[locale].openstack.cancel}
                </button>
                <button
                  type="submit"
                  disabled={payBusy}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {payBusy ? '...' : t.confirmPayment}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Top Up Credit Modal */}
      {showTopUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.topUpTitle}
            </h2>
            <form onSubmit={handleTopUp} className="mt-4 space-y-4">
              {topUpError && <p role="alert">{topUpError}</p>}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.topUpAmount}
                </label>
                <input
                  type="number"
                  min={500000}
                  step={500000}
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.chooseGateway}
                </label>
                <select
                  value={topUpProvider}
                  onChange={(e) => setTopUpProvider(e.target.value as PaymentGatewayProvider)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="vnpay">VNPay QR</option>
                  <option value="momo">MoMo Business</option>
                  <option value="stripe">Stripe Corporate Card</option>
                  <option value="vietqr">VietQR Napas</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.payerAccountLabel}
                </label>
                <input
                  type="text"
                  value={topUpAccount}
                  onChange={(e) => setTopUpAccount(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {translations[locale].openstack.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {translations[locale].topbar.topUpWallet}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Invoice Detail Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {locale === 'vi' ? 'CHỨNG TỪ DỊCH VỤ · STRATACLOUD LAB' : 'SERVICE STATEMENT · STRATACLOUD LAB'}
                </div>
                <h2 className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100 mt-1">
                  {selectedInvoice.invoiceNumber}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {selectedInvoice.tenantName} · MST {selectedInvoice.taxCode}
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => downloadInvoiceCsv(selectedInvoice)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.exportCsv}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2">Description</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Unit Price</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedInvoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 text-slate-800 dark:text-slate-200">{item.description}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {item.quantity} {item.unitLabel}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatMoney(item.unitPriceVnd, currency, rate)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatMoney(item.amountVnd, currency, rate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-sm font-mono tabular-nums">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span>{formatMoney(selectedInvoice.subtotalVnd, currency, rate)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>VAT ({Math.round(selectedInvoice.vatRate * 100)}%)</span>
                <span>{formatMoney(selectedInvoice.vatAmountVnd, currency, rate)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold text-slate-900 dark:text-slate-100 pt-1">
                <span>Total</span>
                <span>{formatMoney(selectedInvoice.totalVnd, currency, rate)}</span>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {translations[locale].common.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
