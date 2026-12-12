import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  Play,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { EASE_OUT_EXPO } from './MotionPrimitives';

type ShowcaseTab = 'nova' | 'ledger' | 'horizon';

interface SimulatedLedgerRow {
  period: string;
  status: 'ACTIVE' | 'SHUTOFF';
  compute: number;
  storage: number;
  network: number;
  isNew?: boolean;
}

const INITIAL_LEDGER: SimulatedLedgerRow[] = [
  { period: '2026-12-11T09:00Z', status: 'ACTIVE', compute: 1200, storage: 0, network: 0 },
  { period: '2026-12-11T10:00Z', status: 'ACTIVE', compute: 1200, storage: 0, network: 0 },
];

function formatVnd(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
}

export function HeroShowcase({
  canRegister,
  onStartWorkspace,
}: {
  canRegister: boolean;
  onStartWorkspace: (mode: 'login' | 'register') => void;
}) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('nova');
  const [vmStatus, setVmStatus] = useState<'ACTIVE' | 'SHUTOFF'>('ACTIVE');
  const [ledgerRows, setLedgerRows] = useState<SimulatedLedgerRow[]>(INITIAL_LEDGER);
  const [workerLog, setWorkerLog] = useState<string>(
    '$ python -m billing.worker  →  Sẵn sàng quét kỳ 2026-12-11T11:00Z',
  );
  const [workerRuns, setWorkerRuns] = useState(0);

  const hourlyRate = vmStatus === 'ACTIVE' ? 1200 : 240;
  const totalLedgerVnd = ledgerRows.reduce((acc, row) => acc + row.compute + row.storage + row.network, 0);
  const vatVnd = Math.round(totalLedgerVnd * 0.08);
  const grandTotalVnd = totalLedgerVnd + vatVnd;

  function handleRunWorker() {
    const nextRun = workerRuns + 1;
    setWorkerRuns(nextRun);
    const hasCurrentBucket = ledgerRows.some((row) => row.period === '2026-12-11T11:00Z');
    if (!hasCurrentBucket) {
      setLedgerRows((prev) => [
        {
          period: '2026-12-11T11:00Z',
          status: vmStatus,
          compute: hourlyRate,
          storage: 0,
          network: 0,
          isNew: true,
        },
        ...prev,
      ]);
      setWorkerLog(
        `$ python -m billing.worker  →  1 giao dịch mới (${vmStatus} · ${formatVnd(hourlyRate)})`,
      );
    } else {
      setWorkerLog(
        '$ python -m billing.worker  →  0 giao dịch mới · Idempotent ON CONFLICT DO NOTHING',
      );
    }
  }

  return (
    <section id="top" className="relative overflow-hidden pt-28 pb-20 sm:pt-36 sm:pb-28 lg:pt-40 lg:pb-32">
      {/* Ambient top aurora & subtle masked architectural grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-24 h-[620px] bg-[radial-gradient(ellipse_75%_55%_at_50%_0%,rgba(56,189,248,0.18),rgba(99,102,241,0.08)_45%,transparent_75%)]"
      />
      <div
        aria-hidden="true"
        className="sc-grid-bg pointer-events-none absolute inset-x-0 top-0 h-[560px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_15%,#000_35%,transparent_100%)]"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Hero copy */}
        <div className="mx-auto max-w-3xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
            className="inline-flex items-center gap-2.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-md"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <span>OpenStack Nova · Keystone · SQLite Ledger</span>
            <span className="hidden h-3 w-px bg-white/15 sm:inline-block" />
            <span className="hidden font-mono text-[11px] text-cyan-300 sm:inline-block">
              DevStack Verified
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.7, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="mt-7 font-display text-4xl font-extrabold tracking-[-0.045em] text-white sm:text-6xl lg:text-[4.35rem] lg:leading-[1.06]"
          >
            Cấp phát VPS OpenStack.
            <br />
            Minh bạch{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-indigo-400 bg-clip-text text-transparent">
              từng giờ cước.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.16, ease: EASE_OUT_EXPO }}
            className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg"
          >
            Cổng tự phục vụ cho doanh nghiệp SME: khởi tạo máy ảo trong project riêng, ghi sổ phí UTC
            chống trùng và đối chiếu chính xác từng UUID với OpenStack Horizon.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.24, ease: EASE_OUT_EXPO }}
            className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row"
          >
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onStartWorkspace(canRegister ? 'register' : 'login')}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_0_0_1px_rgba(125,211,252,0.5),0_18px_40px_-12px_rgba(56,189,248,0.65)] transition-shadow hover:shadow-[0_0_0_1px_rgba(186,230,253,0.7),0_22px_48px_-10px_rgba(56,189,248,0.8)] sm:w-auto"
            >
              {canRegister ? 'Tạo project dùng thử miễn phí' : 'Truy cập Workspace'}
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </motion.button>

            <motion.a
              href="#pricing"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-6 py-3.5 text-sm font-medium text-slate-200 backdrop-blur-md transition-colors hover:border-white/[0.22] hover:bg-white/[0.08] hover:text-white sm:w-auto"
            >
              Xem bảng giá & công thức cước
            </motion.a>
          </motion.div>
        </div>

        {/* Interactive Product Showcase */}
        <motion.div
          initial={{ opacity: 0, y: 32, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.34, ease: EASE_OUT_EXPO }}
          className="relative mx-auto mt-16 max-w-5xl"
        >
          {/* Ambient glow behind showcase window */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-6 -top-8 bottom-8 rounded-3xl bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.22),rgba(79,70,229,0.08)_50%,transparent_78%)] blur-2xl"
          />

          <div className="relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#090f1d]/90 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-xl">
            <div className="sc-hairline-top h-px w-full" />

            {/* Window Chrome */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-white/[0.02] px-4 py-3 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                </div>
                <div className="hidden items-center gap-2 rounded-md border border-white/[0.07] bg-[#050811]/70 px-2.5 py-1 font-mono text-[11px] text-slate-400 sm:flex">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                  <span>portal.stratacloud.vn</span>
                  <span className="text-slate-600">/</span>
                  <span className="text-slate-300">project: faa8c88b...</span>
                </div>
              </div>

              {/* Interactive Tab Switcher */}
              <div
                role="tablist"
                aria-label="Mô phỏng giao diện StrataCloud"
                className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#050811]/80 p-1"
              >
                {(
                  [
                    ['nova', 'Máy ảo Nova', Server],
                    ['ledger', 'Sổ phí UTC', Terminal],
                    ['horizon', 'Hóa đơn & Horizon', FileSpreadsheet],
                  ] as const
                ).map(([id, label, Icon]) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(id)}
                      className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                        active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hero-showcase-tab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-md border border-cyan-400/25 bg-cyan-400/15"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Showcase Viewport */}
            <div className="p-4 sm:p-6">
              <AnimatePresence mode="wait">
                {activeTab === 'nova' && (
                  <motion.div
                    key="nova"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                    className="grid gap-4 lg:grid-cols-12"
                  >
                    {/* Main VM Control Card */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#0c1427]/85 p-5 lg:col-span-7">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-display text-base font-semibold text-white">
                              sme-web-0355c2
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                                vmStatus === 'ACTIVE'
                                  ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                                  : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  vmStatus === 'ACTIVE' ? 'bg-emerald-400' : 'bg-amber-400'
                                }`}
                              />
                              {vmStatus}
                            </span>
                          </div>
                          <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                            UUID: 15534bec-5f34-4e56-ad61-ab426591be83
                          </p>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setVmStatus((s) => (s === 'ACTIVE' ? 'SHUTOFF' : 'ACTIVE'))}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            vmStatus === 'ACTIVE'
                              ? 'border-amber-400/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                              : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20'
                          }`}
                        >
                          <Power className="h-3.5 w-3.5" />
                          {vmStatus === 'ACTIVE' ? 'Thử tắt máy (SHUTOFF)' : 'Bật lại (ACTIVE)'}
                        </motion.button>
                      </div>

                      <div className="mt-5 grid grid-cols-3 gap-2.5">
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                          <span className="text-[11px] text-slate-400">Flavor Nova</span>
                          <p className="mt-1 font-mono text-xs font-semibold text-white">m1.tiny</p>
                          <span className="text-[11px] text-slate-500">1 vCPU · 512 MB</span>
                        </div>
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                          <span className="text-[11px] text-slate-400">Image & Mạng</span>
                          <p className="mt-1 font-mono text-xs font-semibold text-white">CirrOS</p>
                          <span className="text-[11px] text-slate-500">private · 10.0.0.24</span>
                        </div>
                        <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/[0.06] p-3">
                          <span className="text-[11px] text-cyan-200/80">Đơn giá hiện tại</span>
                          <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-cyan-300">
                            {formatVnd(hourlyRate)}/giờ
                          </p>
                          <span className="text-[11px] text-cyan-200/60">
                            {vmStatus === 'ACTIVE' ? '100% ACTIVE' : '20% SHUTOFF (-80%)'}
                          </span>
                        </div>
                      </div>

                      {/* Console Output preview */}
                      <div className="mt-4 rounded-lg border border-white/[0.06] bg-[#050811] p-3 font-mono text-[11px] leading-relaxed text-slate-400">
                        <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
                          <span>Nova Console Output · GET /api/vms/15534bec.../console</span>
                          <span className="text-emerald-400">200 OK</span>
                        </div>
                        <p className="text-slate-300">
                          {vmStatus === 'ACTIVE'
                            ? '[ OK ] Started CirrOS guest instance · cloud-init finished · eth0 10.0.0.24'
                            : '[ INFO ] ACPI poweroff received from OpenStack Nova · VM state = SHUTOFF'}
                        </p>
                      </div>
                    </div>

                    {/* Side Telemetry Panel */}
                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0c1427]/65 p-5 lg:col-span-5">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">
                            Mức tiêu thụ kỳ hiện tại
                          </span>
                          <span className="rounded bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                            UTC Hour
                          </span>
                        </div>
                        <div className="mt-3 flex items-baseline gap-2">
                          <span className="font-display text-3xl font-bold tabular-nums tracking-tight text-white">
                            {formatVnd(hourlyRate)}
                          </span>
                          <span className="text-xs text-slate-400">/ giờ compute</span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-400">
                          Bấm nút <strong className="text-slate-200">Thử tắt máy</strong> bên trái để
                          xem quy tắc giảm 80% phí compute ngay lập tức.
                        </p>
                      </div>

                      <div className="space-y-2 border-t border-white/[0.07] pt-3.5 text-xs">
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                            Trạng thái tính cước
                          </span>
                          <span className="font-mono text-slate-200">ACTIVE 100% · SHUTOFF 20%</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-400">
                          <span>BUILD / ERROR</span>
                          <span className="font-mono text-emerald-300">0 ₫ (Bỏ qua)</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-400">
                          <span>Cinder / Floating IP</span>
                          <span className="font-mono text-slate-200">25 ₫/GB · 350 ₫/IP</span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'ledger' && (
                  <motion.div
                    key="ledger"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                    className="space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#050811]/90 px-4 py-3">
                      <div className="flex items-center gap-2.5 font-mono text-xs text-emerald-300">
                        <Terminal className="h-4 w-4 shrink-0 text-cyan-400" />
                        <span className="break-all">{workerLog}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {workerRuns > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setLedgerRows(INITIAL_LEDGER);
                              setWorkerRuns(0);
                              setWorkerLog(
                                '$ python -m billing.worker  →  Sẵn sàng quét kỳ 2026-12-11T11:00Z',
                              );
                            }}
                            className="rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                          >
                            Đặt lại
                          </button>
                        )}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={handleRunWorker}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-400/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/35 transition-colors hover:bg-cyan-400/25"
                        >
                          {workerRuns > 0 ? (
                            <RefreshCw className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          {workerRuns === 0 ? 'Chạy Worker lần 1' : 'Chạy lại cùng giờ (Test Idempotent)'}
                        </motion.button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0c1427]/80">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.07] bg-white/[0.02] text-slate-400">
                            <th className="px-4 py-3 font-medium">Kỳ UTC</th>
                            <th className="px-4 py-3 font-medium">Máy ảo & UUID</th>
                            <th className="px-4 py-3 font-medium">Trạng thái</th>
                            <th className="px-4 py-3 text-right font-medium">Compute</th>
                            <th className="px-4 py-3 text-right font-medium">Tổng kỳ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                          {ledgerRows.map((row) => (
                            <tr
                              key={row.period}
                              className={row.isNew ? 'bg-cyan-400/[0.07]' : 'bg-transparent'}
                            >
                              <td className="px-4 py-3 text-slate-200">{row.period}</td>
                              <td className="px-4 py-3">
                                <span className="font-sans font-medium text-white">sme-web-0355c2</span>
                                <span className="block text-[10px] text-slate-500">
                                  15534bec-5f34-4e56-ad61-ab426591be83
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                                    row.status === 'ACTIVE'
                                      ? 'bg-emerald-400/15 text-emerald-300'
                                      : 'bg-amber-400/15 text-amber-300'
                                  }`}
                                >
                                  {row.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right text-slate-300">
                                {formatVnd(row.compute)}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-cyan-300">
                                {formatVnd(row.compute + row.storage + row.network)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'horizon' && (
                  <motion.div
                    key="horizon"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                    className="grid gap-4 md:grid-cols-2"
                  >
                    <div className="rounded-xl border border-white/[0.08] bg-[#0c1427]/85 p-5">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-mono text-xs text-cyan-300">Chứng từ SC-DAC0C4E8</span>
                          <h3 className="mt-0.5 font-display text-base font-semibold text-white">
                            Hóa đơn đối soát tháng UTC
                          </h3>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300">
                          <Download className="h-3 w-3 text-cyan-400" />
                          CSV
                        </span>
                      </div>
                      <dl className="mt-4 space-y-2 border-t border-white/[0.07] pt-3 text-xs tabular-nums">
                        <div className="flex justify-between text-slate-400">
                          <dt>Số kỳ chưa xuất hóa đơn</dt>
                          <dd className="font-mono text-slate-200">{ledgerRows.length} kỳ UTC</dd>
                        </div>
                        <div className="flex justify-between text-slate-400">
                          <dt>Tạm tính (từ SQLite Ledger)</dt>
                          <dd className="font-mono text-slate-200">{formatVnd(totalLedgerVnd)}</dd>
                        </div>
                        <div className="flex justify-between text-slate-400">
                          <dt>VAT mẫu (8%)</dt>
                          <dd className="font-mono text-slate-200">{formatVnd(vatVnd)}</dd>
                        </div>
                        <div className="flex justify-between border-t border-white/[0.07] pt-2 text-sm font-semibold text-white">
                          <dt>Tổng cộng</dt>
                          <dd className="font-mono text-cyan-300">{formatVnd(grandTotalVnd)}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-xl border border-emerald-400/20 bg-emerald-950/20 p-5">
                      <div className="flex items-center gap-2 text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        <span className="text-xs font-semibold uppercase tracking-wider">
                          Khớp trực tiếp OpenStack Horizon
                        </span>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                        Nhà vận hành sao chép UUID từ bất kỳ dòng phí nào trên hóa đơn và kiểm tra tức thì
                        tại <strong className="text-white">Horizon → Project → Compute → Instances</strong>.
                      </p>
                      <div className="mt-4 space-y-1.5 rounded-lg border border-white/[0.08] bg-[#050811]/85 p-3 font-mono text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Instance ID</span>
                          <span className="text-emerald-300">15534bec...be83</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Keystone Project</span>
                          <span className="text-slate-200">faa8c88b...bc0a</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Cross-tenant API</span>
                          <span className="text-cyan-300">HTTP 404 Isolated</span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
