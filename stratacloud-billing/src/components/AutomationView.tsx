import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  PowerOff,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  calculateScheduleMonthlySavings,
  evaluateBudgetGuardrail,
} from '../lib/billingEngine';
import { formatMoney, formatShortDate } from '../lib/format';
import type { Locale } from '../lib/i18n';
import { translations } from '../lib/i18n';
import { api } from '../lib/portal';
import type { DashboardSnapshot, GuardrailEvent, VmEnvironment } from '../lib/types';

interface AutomationViewProps {
  data: DashboardSnapshot;
  locale: Locale;
  onRefresh: () => Promise<void>;
}

export function AutomationView({ data, locale, onRefresh }: AutomationViewProps) {
  const t = translations[locale].automation;
  const currency = data.policy.currency;
  const rate = data.policy.usdExchangeRate;

  // Guardrail form state
  const [enabled, setEnabled] = useState(data.budgetGuardrail.enabled);
  const [warnPct, setWarnPct] = useState(data.budgetGuardrail.warningThresholdPct);
  const [stopPct, setStopPct] = useState(data.budgetGuardrail.autoStopThresholdPct);
  const [notifyEmails, setNotifyEmails] = useState(data.budgetGuardrail.notifyEmails);
  const [targetEnvs, setTargetEnvs] = useState<VmEnvironment[]>(
    data.budgetGuardrail.targetEnvironments
  );
  const [guardrailBusy, setGuardrailBusy] = useState(false);
  const [guardrailFeedback, setGuardrailFeedback] = useState<string | null>(null);
  const [guardrailError, setGuardrailError] = useState<string | null>(null);

  // Schedule modal state
  const [showSchedModal, setShowSchedModal] = useState(false);
  const [schedName, setSchedName] = useState('');
  const [startTime, setStartTime] = useState('07:30');
  const [stopTime, setStopTime] = useState('20:00');
  const [daysOfWeek, setDaysOfWeek] = useState<'Mon–Fri' | 'Daily'>('Mon–Fri');
  const [targetIds, setTargetIds] = useState<string[]>(() =>
    data.instances.slice(0, 2).map((vm) => vm.id),
  );
  const [schedError, setSchedError] = useState<string | null>(null);
  const [execBusyId, setExecBusyId] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(data.budgetGuardrail.enabled);
    setWarnPct(data.budgetGuardrail.warningThresholdPct);
    setStopPct(data.budgetGuardrail.autoStopThresholdPct);
    setNotifyEmails(data.budgetGuardrail.notifyEmails);
    setTargetEnvs(data.budgetGuardrail.targetEnvironments);
  }, [data.budgetGuardrail]);

  useEffect(() => {
    const validIds = new Set(data.instances.map((vm) => vm.id));
    setTargetIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      return kept.length > 0 ? kept : data.instances.slice(0, 2).map((vm) => vm.id);
    });
  }, [data.instances]);

  useEffect(() => {
    if (!showSchedModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSchedModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSchedModal]);

  const month = new Date().toISOString().slice(0, 7);
  const currentSpend = data.ledger.filter(entry => entry.cycleWindow.startsWith(month))
    .reduce((sum, entry) => sum + entry.totalVnd, 0);
  const liveEval = evaluateBudgetGuardrail({
    currentSpendVnd: currentSpend,
    monthlyBudgetVnd: data.policy.monthlyBudgetVnd,
    config: data.budgetGuardrail,
    instances: data.instances,
    flavors: data.flavors,
    policy: data.policy,
  });

  function toggleEnv(env: VmEnvironment) {
    setTargetEnvs((prev) =>
      prev.includes(env) ? prev.filter((e) => e !== env) : [...prev, env]
    );
  }

  function toggleTargetVm(id: string) {
    setTargetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSaveGuardrail(e: FormEvent) {
    e.preventDefault();
    setGuardrailBusy(true);
    setGuardrailFeedback(null);
    setGuardrailError(null);
    try {
      await api(
        '/automation/guardrail',
        {
          enabled,
          warningThresholdPct: Number(warnPct),
          autoStopThresholdPct: Number(stopPct),
          notifyEmails,
          targetEnvironments: targetEnvs,
        },
        'PATCH',
      );
      await onRefresh();
      setGuardrailFeedback(
        locale === 'vi' ? 'Đã lưu cấu hình bảo vệ ngân sách.' : 'Guardrail policy saved.',
      );
    } catch (err) {
      setGuardrailError(String(err));
    } finally {
      setGuardrailBusy(false);
    }
  }

  async function handleEvaluateGuardrail(forceBreachTest: boolean) {
    setGuardrailBusy(true);
    setGuardrailFeedback(null);
    setGuardrailError(null);
    try {
      const result = await api<{
        status?: string;
        evaluation?: { spendPct?: number };
        event?: GuardrailEvent | null;
      }>('/automation/guardrail/evaluate', { forceBreachTest });
      await onRefresh();
      if (result?.event?.message) {
        setGuardrailFeedback(result.event.message);
      } else {
        const pct = result?.evaluation?.spendPct ?? liveEval.spendPct;
        setGuardrailFeedback(
          locale === 'vi'
            ? `Chi tiêu hiện tại (${pct}%) đang nằm trong ngưỡng an toàn.`
            : `Current spend (${pct}%) is within nominal budget.`,
        );
      }
    } catch (err) {
      setGuardrailError(String(err));
    } finally {
      setGuardrailBusy(false);
    }
  }

  async function handleToggleSchedule(id: string, nextEnabled: boolean) {
    setGuardrailError(null);
    try {
      await api(`/automation/schedules/${id}`, { enabled: nextEnabled }, 'PATCH');
      await onRefresh();
    } catch (err) {
      setGuardrailError(String(err));
    }
  }

  async function handleExecuteSchedule(id: string, action: 'start' | 'stop') {
    setExecBusyId(`${id}:${action}`);
    setGuardrailError(null);
    try {
      await api(`/automation/schedules/${id}/execute`, { action });
      await onRefresh();
    } catch (err) {
      setGuardrailError(String(err));
    } finally {
      setExecBusyId(null);
    }
  }

  async function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    if (!schedName.trim()) {
      setSchedError(locale === 'vi' ? 'Vui lòng nhập tên lịch trình.' : 'Enter schedule name.');
      return;
    }
    if (targetIds.length === 0) {
      setSchedError(
        locale === 'vi' ? 'Chọn ít nhất một máy chủ OpenStack.' : 'Select at least one VM.',
      );
      return;
    }
    setSchedError(null);
    try {
      await api('/automation/schedules', {
        name: schedName.trim(),
        startTime,
        stopTime,
        daysOfWeek,
        targetInstanceIds: targetIds,
      });
      setSchedName('');
      setShowSchedModal(false);
      await onRefresh();
    } catch (err) {
      setSchedError(String(err));
    }
  }

  const instanceMap = new Map(data.instances.map((vm) => [vm.id, vm]));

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

        <button
          type="button"
          onClick={() => setShowSchedModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {t.newScheduleBtn}
        </button>
      </div>

      {/* Section 1: Budget Guardrail & Auto-Stop Policy */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveGuardrail}
          className="xl:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.guardrailTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {t.guardrailSubtitle}
              </p>
            </div>
            <div className="shrink-0">
              {data.budgetGuardrail.currentStatus === 'breached' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
                  <ShieldAlert className="w-4 h-4" />
                  {t.statusBreached}
                </span>
              ) : data.budgetGuardrail.currentStatus === 'warning' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                  {t.statusWarning}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  {t.statusNominal}
                </span>
              )}
            </div>
          </div>

          {/* Spend vs Budget Threshold Meter */}
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                {formatMoney(currentSpend, currency, rate)} /{' '}
                {formatMoney(data.policy.monthlyBudgetVnd, currency, rate)}
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {liveEval.spendPct}%
              </span>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  liveEval.spendPct >= stopPct
                    ? 'bg-red-600'
                    : liveEval.spendPct >= warnPct
                    ? 'bg-amber-500'
                    : 'bg-blue-600 dark:bg-blue-500'
                }`}
                style={{ width: `${Math.min(100, liveEval.spendPct)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span>{t.warnLabel}: {warnPct}%</span>
              <span>
                {t.eligibleVms}: {liveEval.eligibleInstances.length} ({t.savePerHr}{' '}
                {formatMoney(liveEval.hourlySavingsVnd, currency, rate)}/hr)
              </span>
              <span>{t.autoStopLabel}: {stopPct}%</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="guardrail-warn-pct"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t.warnThreshold}
              </label>
              <input
                id="guardrail-warn-pct"
                type="number"
                min={10}
                max={100}
                value={warnPct}
                onChange={(e) => setWarnPct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="guardrail-stop-pct"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t.stopThreshold}
              </label>
              <input
                id="guardrail-stop-pct"
                type="number"
                min={20}
                max={150}
                value={stopPct}
                onChange={(e) => setStopPct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="guardrail-emails"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t.notifyEmails}
              </label>
              <input
                id="guardrail-emails"
                type="text"
                value={notifyEmails}
                onChange={(e) => setNotifyEmails(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.targetEnvs}
              </div>
              <div className="flex items-center gap-4 text-sm">
                {(['dev', 'staging', 'production'] as const).map((env) => (
                  <label key={env} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={targetEnvs.includes(env)}
                      onChange={() => toggleEnv(env)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                      {env}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              {t.guardrailEnabled}
            </label>
          </div>

          {guardrailError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {guardrailError}
            </p>
          )}

          {guardrailFeedback && (
            <div
              data-testid="guardrail-feedback"
              className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200"
            >
              {guardrailFeedback}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={guardrailBusy}
                onClick={() => handleEvaluateGuardrail(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t.evaluateNow}
              </button>
              <button
                type="button"
                disabled={guardrailBusy}
                onClick={() => handleEvaluateGuardrail(true)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 whitespace-nowrap"
              >
                {t.simulateBreach}
              </button>
            </div>
            <button
              type="submit"
              disabled={guardrailBusy}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
            >
              {t.saveGuardrail}
            </button>
          </div>
        </form>

        {/* Guardrail Enforcement History */}
        <div className="xl:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.guardrailHistory}
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
            {data.guardrailEvents.map((ev) => (
              <div key={ev.id} className="px-6 py-3.5 text-sm space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {ev.actionTaken.toUpperCase()} · {ev.spendPct}%
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatShortDate(ev.timestamp, locale)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {ev.message}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 2: Business-Hours Compute Scheduler */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.schedulerTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.schedulerSubtitle}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.computeSchedules.map((sched) => {
            const savings = calculateScheduleMonthlySavings({
              schedule: sched,
              instances: data.instances,
              flavors: data.flavors,
              policy: data.policy,
            });
            const targetNames = sched.targetInstanceIds
              .map((id) => {
                const vm = instanceMap.get(id);
                return vm ? `${vm.name} (${vm.status})` : id;
              })
              .join(', ');

            return (
              <div
                key={sched.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {sched.name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-blue-700 dark:text-blue-400">
                      <Clock className="w-3.5 h-3.5" />
                      {sched.startTime} – {sched.stopTime} · {sched.daysOfWeek}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono leading-relaxed">
                    {targetNames}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-left lg:text-right font-mono tabular-nums mr-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {t.estSavings}
                    </div>
                    <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      -{formatMoney(savings.monthlySavingsVnd, currency, rate)} ({savings.savingsPct}%)
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleSchedule(sched.id, !sched.enabled)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                      sched.enabled
                        ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {sched.enabled ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {translations[locale].reports.enabled}
                      </span>
                    ) : (
                      translations[locale].reports.paused
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={execBusyId === `${sched.id}:start`}
                    onClick={() => handleExecuteSchedule(sched.id, 'start')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    {t.runStart}
                  </button>

                  <button
                    type="button"
                    disabled={execBusyId === `${sched.id}:stop`}
                    onClick={() => handleExecuteSchedule(sched.id, 'stop')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                  >
                    <PowerOff className="w-3.5 h-3.5" />
                    {t.runStop}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create Compute Schedule Modal */}
      {showSchedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl"
          >
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.modalSchedTitle}
            </h2>
            <form onSubmit={handleCreateSchedule} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.fieldSchedName}
                </label>
                <input
                  type="text"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="Kế toán & POS Giờ hành chính"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldStartTime}
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldStopTime}
                  </label>
                  <input
                    type="time"
                    value={stopTime}
                    onChange={(e) => setStopTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldDays}
                  </label>
                  <select
                    value={daysOfWeek}
                    onChange={(e) => setDaysOfWeek(e.target.value as 'Mon–Fri' | 'Daily')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Mon–Fri">Mon–Fri (22d/mo)</option>
                    <option value="Daily">Daily (30d/mo)</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                  {t.fieldTargets}
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                  {data.instances.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {locale === 'vi'
                        ? 'Project chưa có máy ảo nào. Hãy tạo VM ở tab Máy ảo trước.'
                        : 'No VMs found in this project yet.'}
                    </p>
                  )}
                  {data.instances.map((vm) => (
                    <label key={vm.id} className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={targetIds.includes(vm.id)}
                          onChange={() => toggleTargetVm(vm.id)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="font-medium">{vm.name}</span>
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {vm.environment} · {vm.status}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {schedError && <p className="text-xs text-red-600 dark:text-red-400">{schedError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSchedModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {translations[locale].openstack.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {translations[locale].common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
