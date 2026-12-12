import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Download, Eye, Play, Plus } from 'lucide-react';
import { formatMoney, formatShortDate } from '../lib/format';
import type { Locale } from '../lib/i18n';
import { translations } from '../lib/i18n';
import { api } from '../lib/portal';
import type { DashboardSnapshot, GeneratedReport, ReportFrequency, ReportType } from '../lib/types';

interface ReportsViewProps {
  data: DashboardSnapshot;
  locale: Locale;
  onRefresh: () => Promise<void>;
  showCreateModal: boolean;
  setShowCreateModal: (open: boolean) => void;
}

export function ReportsView({
  data,
  locale,
  onRefresh,
  showCreateModal,
  setShowCreateModal,
}: ReportsViewProps) {
  const t = translations[locale].reports;
  const currency = data.policy.currency;
  const rate = data.policy.usdExchangeRate;

  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [previewReport, setPreviewReport] = useState<GeneratedReport | null>(null);

  // Create schedule form
  const [name, setName] = useState('');
  const [type, setType] = useState<ReportType>('weekly_finops');
  const [frequency, setFrequency] = useState<ReportFrequency>('weekly');
  const [recipients, setRecipients] = useState('finance@anphat-sme.vn');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!showCreateModal && !previewReport) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewReport) setPreviewReport(null);
        else setShowCreateModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showCreateModal, previewReport, setShowCreateModal]);

  async function handleRunNow(scheduleId: string) {
    setBusyScheduleId(scheduleId);
    setActionError(null);
    try {
      await api(`/reports/run/${scheduleId}`, {});
      await onRefresh();
    } catch (err) {
      setActionError(String(err));
    } finally {
      setBusyScheduleId(null);
    }
  }

  async function handleToggle(scheduleId: string, enabled: boolean) {
    setActionError(null);
    try {
      await api(`/reports/schedules/${scheduleId}`, { enabled }, 'PATCH');
      await onRefresh();
    } catch (err) {
      setActionError(String(err));
    }
  }

  async function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !recipients.trim()) {
      setFormError(locale === 'vi' ? 'Vui lòng nhập tên báo cáo và email người nhận.' : 'Report title and recipients required.');
      return;
    }
    setFormError(null);
    try {
      await api('/reports/schedules', {
        name: name.trim(),
        type,
        frequency,
        format: 'csv',
        recipients: recipients.trim(),
      });
      setName('');
      setShowCreateModal(false);
      await onRefresh();
    } catch (err) {
      setFormError(String(err));
    }
  }

  function downloadCsv(report: GeneratedReport) {
    const content = report.csvContent.startsWith('\uFEFF')
      ? report.csvContent
      : `\uFEFF${report.csvContent}`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const freqLabel = (f: ReportFrequency) => {
    if (f === 'daily') return t.freqDaily;
    if (f === 'weekly') return t.freqWeekly;
    return t.freqMonthly;
  };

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
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {translations[locale].topbar.newSchedule}
        </button>
      </div>

      {actionError && (
        <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
          {actionError}
        </p>
      )}

      {/* Scheduled Automation Rules */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.schedulesTitle}
          </h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.reportSchedules.map((sched) => (
            <div
              key={sched.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {sched.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {freqLabel(sched.frequency)} · {sched.format.toUpperCase()} · {sched.recipients}
                  {sched.lastRunAt && ` · Last: ${formatShortDate(sched.lastRunAt, locale)}`}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggle(sched.id, !sched.enabled)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    sched.enabled
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sched.enabled ? t.enabled : t.paused}
                </button>
                <button
                  type="button"
                  disabled={busyScheduleId === sched.id}
                  onClick={() => handleRunNow(sched.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  {t.runNow}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Generated Reports Archive */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.archiveTitle} ({data.generatedReports.length})
          </h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.generatedReports.map((rep) => (
            <div
              key={rep.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {rep.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatShortDate(rep.generatedAt, locale)} · {rep.rowCount} rows · {rep.summaryText}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono tabular-nums text-xs font-medium text-slate-700 dark:text-slate-300">
                  {formatMoney(rep.totalAmountVnd, currency, rate)}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewReport(rep)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {t.preview}
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsv(rep)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.downloadCsv}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create Report Schedule Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.createScheduleTitle}
            </h2>
            <form onSubmit={handleCreateSchedule} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.fieldReportName}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Executive FinOps Digest"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldReportType}
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as ReportType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily_burn">Daily Cloud Burn</option>
                    <option value="weekly_finops">Weekly FinOps</option>
                    <option value="monthly_vat">Monthly VAT Ledger</option>
                    <option value="inventory_alert">Smart Inventory Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.fieldFrequency}
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as ReportFrequency)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">{t.freqDaily}</option>
                    <option value="weekly">{t.freqWeekly}</option>
                    <option value="monthly">{t.freqMonthly}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.fieldRecipients}
                </label>
                <input
                  type="text"
                  value={recipients}
                  onChange={(e) => setRecipients(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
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

      {/* CSV Preview Modal */}
      {previewReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {previewReport.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewReport.summaryText}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReport(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {translations[locale].common.close}
              </button>
            </div>
            <pre className="max-h-96 overflow-auto p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono whitespace-pre">
              {previewReport.csvContent}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
