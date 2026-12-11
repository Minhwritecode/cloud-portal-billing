import { ArrowUpRight, AlertTriangle, CreditCard, Server, ShieldCheck, ShieldAlert, Wallet } from 'lucide-react';
import { calculateInstanceHourlyCharge, calculateScheduleMonthlySavings, evaluateInventoryHealth } from '../lib/billingEngine';
import { formatMoney, formatShortDate } from '../lib/format';
import type { Locale } from '../lib/i18n';
import { translations } from '../lib/i18n';
import type { DashboardSnapshot } from '../lib/types';
import { SpendCharts } from './SpendCharts';

interface OverviewViewProps {
  data: DashboardSnapshot;
  locale: Locale;
  onNavigate: (tab: 'openstack' | 'billing' | 'invoices' | 'inventory' | 'reports' | 'automation') => void;
  onOpenTopUp: () => void;
}

export function OverviewView({ data, locale, onNavigate, onOpenTopUp }: OverviewViewProps) {
  const t = translations[locale].overview;
  const currency = data.policy.currency;
  const rate = data.policy.usdExchangeRate;

  const month = new Date().toISOString().slice(0, 7);
  const monthlySpend = data.ledger.filter(entry => entry.cycleWindow.startsWith(month))
    .reduce((sum, entry) => sum + entry.totalVnd, 0);
  const budgetPct = Math.min(100, Math.round((monthlySpend / Math.max(1, data.policy.monthlyBudgetVnd)) * 100));

  const flavorMap = new Map(data.flavors.map((f) => [f.id, f]));
  const activeVms = data.instances.filter((vm) => vm.status === 'ACTIVE');
  const hourlyBurn = data.instances.reduce((sum, vm) => {
    const ch = calculateInstanceHourlyCharge(vm, flavorMap.get(vm.flavorId), data.policy);
    return sum + ch.totalVnd;
  }, 0);

  const openInvoices = data.invoices.filter((i) => i.status === 'pending' || i.status === 'overdue');
  const openReceivables = openInvoices.reduce((sum, i) => sum + i.totalVnd, 0);

  const alertInventory = data.inventory.filter((item) => evaluateInventoryHealth(item).health !== 'optimal');

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {t.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            {t.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 shrink-0">
          <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.walletTitle}</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatMoney(data.walletBalanceVnd, currency, rate)}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenTopUp}
            className="ml-2 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            + {translations[locale].topbar.topUpWallet}
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.kpiMonthlySpend}
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(monthlySpend, currency, rate)}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.kpiBudgetOf}: {formatMoney(data.policy.monthlyBudgetVnd, currency, rate)}</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {budgetPct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${budgetPct > 85 ? 'bg-amber-500' : 'bg-blue-600 dark:bg-blue-500'}`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.kpiHourlyBurn}</span>
            <Server className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(hourlyBurn, currency, rate)}
          </div>
          <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
            <span className="truncate">
              <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 mr-1">
                {activeVms.length}/{data.instances.length}
              </span>
              {t.kpiActiveVms}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('openstack')}
              className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              Nova <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.kpiUnpaidInvoices}</span>
            <CreditCard className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {formatMoney(openReceivables, currency, rate)}
          </div>
          <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
            <span className="truncate">
              <span className="font-mono tabular-nums font-medium text-amber-700 dark:text-amber-400 mr-1">
                {openInvoices.length}
              </span>
              {t.kpiDueCount}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              {t.viewAllInvoices} <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.kpiInventoryAlerts}</span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {alertInventory.length}
          </div>
          <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
            <span className="truncate">{t.kpiRestockNeed}</span>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              {t.viewInventory} <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Budget Guardrail & Business-Hours Scheduler Strip */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {data.budgetGuardrail.currentStatus === 'breached' ? (
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          ) : data.budgetGuardrail.currentStatus === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
            <span className="font-semibold text-slate-900 dark:text-slate-100 mr-1.5">
              {translations[locale].automation.guardrailTitle}:
            </span>
            {locale === 'vi'
              ? `Cảnh báo ${data.budgetGuardrail.warningThresholdPct}% · Auto-SHUTOFF ${data.budgetGuardrail.autoStopThresholdPct}% (${data.budgetGuardrail.targetEnvironments.join(', ')}) · Tiết kiệm lịch chạy `
              : `Warn ${data.budgetGuardrail.warningThresholdPct}% · Auto-SHUTOFF ${data.budgetGuardrail.autoStopThresholdPct}% (${data.budgetGuardrail.targetEnvironments.join(', ')}) · Scheduled savings `}
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
              {formatMoney(
                data.computeSchedules
                  .filter((s) => s.enabled)
                  .reduce(
                    (sum, s) =>
                      sum +
                      calculateScheduleMonthlySavings({
                        schedule: s,
                        instances: data.instances,
                        flavors: data.flavors,
                        policy: data.policy,
                      }).monthlySavingsVnd,
                    0
                  ),
                currency,
                rate
              )}
              /mo
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('automation')}
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          {translations[locale].nav.automation} <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Real-Time Spend Analytics */}
      <SpendCharts
        series={data.spendSeries}
        currency={currency}
        usdExchangeRate={rate}
        locale={locale}
        chartTitle={t.chartTitle}
        chartSubtitle={t.chartSubtitle}
        budgetLineLabel={t.budgetLine}
        breakdownTitle={t.breakdownTitle}
      />

      {/* Recent Ledger + Payment Settlements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.recentActivityTitle}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {translations[locale].nav.billing}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.ledger.slice(0, 5).map((entry) => (
              <div key={entry.id} className="px-6 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {entry.instanceName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    {entry.cycleWindow} · {entry.flavorName} · {entry.vmStatus}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {formatMoney(entry.totalVnd, currency, rate)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {(entry.appliedRatio * 100).toFixed(0)}% rate
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {translations[locale].invoices.gatewayHistoryTitle}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.viewAllInvoices}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.payments.slice(0, 5).map((tx) => (
              <div key={tx.id} className="px-6 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {tx.invoiceNumber} · <span className="uppercase">{tx.provider}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {tx.payerAccount} · {formatShortDate(tx.createdAt, locale)}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="font-medium text-emerald-700 dark:text-emerald-400">
                    +{formatMoney(tx.amountVnd, currency, rate)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {tx.transactionRef}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
