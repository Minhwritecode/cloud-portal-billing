import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Building2,
  CheckCircle2,
  CloudCog,
  Cpu,
  Database,
  Globe2,
  GraduationCap,
  LineChart,
  ShieldCheck,
} from 'lucide-react';
import {
  Reveal,
  SectionHeading,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from './MotionPrimitives';

type PricingViewMode = 'active' | 'shutoff' | 'monthly';

const FLAVORS = [
  { name: 'm1.tiny', vcpu: '1 vCPU', ram: '512 MB', disk: '1 GB', active: 1200, tag: 'Lab & Micro' },
  { name: 'm1.small', vcpu: '1 vCPU', ram: '2 GB', disk: '20 GB', active: 2600, tag: 'Staging' },
  { name: 'm1.medium', vcpu: '2 vCPU', ram: '4 GB', disk: '40 GB', active: 5200, tag: 'Phổ biến SME', featured: true },
  { name: 'm1.large', vcpu: '4 vCPU', ram: '8 GB', disk: '80 GB', active: 10400, tag: 'Web & API' },
  { name: 'c2.xlarge', vcpu: '8 vCPU', ram: '16 GB', disk: '160 GB', active: 19800, tag: 'Workload cao' },
] as const;

const METRICS = [
  {
    value: '0%',
    label: 'Giao dịch ghi trùng',
    detail: 'Khóa duy nhất SQLite theo (project, UUID, giờ UTC)',
  },
  {
    value: '20%',
    label: 'Phí compute khi SHUTOFF',
    detail: 'Giảm ngay 80% chi phí khi tắt máy ngoài giờ làm việc',
  },
  {
    value: '100%',
    label: 'Khớp UUID trên Horizon',
    detail: 'Mọi dòng hóa đơn truy ngược thẳng về instance Nova',
  },
  {
    value: '60s',
    label: 'Chu kỳ lấy mẫu Worker',
    detail: 'Theo dõi trạng thái tự động, bỏ qua BUILD & ERROR',
  },
] as const;

const PERSONAS = [
  {
    icon: Building2,
    role: 'SME có đội IT nội bộ',
    benefit: 'Mỗi nhóm tự tạo và tắt môi trường thử nghiệm; bộ phận IT tra chi phí rành mạch theo từng project.',
  },
  {
    icon: CloudCog,
    role: 'Nhà cung cấp VPS',
    benefit: 'Mở cổng tự phục vụ ngay phía trước cụm OpenStack sẵn có; quản trị image, flavor và mạng tập trung.',
  },
  {
    icon: LineChart,
    role: 'Đội DevOps & FinOps',
    benefit: 'Giải trình mọi khoản phí ứng dụng đến tận UUID, kỳ UTC, trạng thái và phần phụ trội lưu trữ / IP.',
  },
  {
    icon: GraduationCap,
    role: 'Trường học & Phòng Lab',
    benefit: 'Giao project độc lập cho từng nhóm thực hành; giảng viên đối chiếu trực tiếp cùng UUID trên Horizon.',
  },
] as const;

function formatVnd(amount: number) {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
}

export function TrustAndPricingSection() {
  const [viewMode, setViewMode] = useState<PricingViewMode>('active');

  function displayPrice(activeHourly: number) {
    if (viewMode === 'active') return { amount: formatVnd(activeHourly), unit: '/ giờ ACTIVE' };
    if (viewMode === 'shutoff') return { amount: formatVnd(Math.round(activeHourly * 0.2)), unit: '/ giờ SHUTOFF' };
    return { amount: formatVnd(activeHourly * 720), unit: '/ 30 ngày (720h)' };
  }

  return (
    <>
      {/* Pricing Transparency Section */}
      <section id="pricing" className="relative border-t border-white/[0.06] py-24 sm:py-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Bảng giá minh bạch"
            title="Công thức tính cước đơn giản,"
            highlight="không chi phí ẩn."
            subtitle="Đơn giá tham chiếu đang áp dụng trong hệ thống StrataCloud. Form tạo VM và Billing Worker đọc cùng một bảng giá theo giờ hiệu lực UTC."
          />

          {/* Interactive Rate Mode Switch */}
          <Reveal delay={0.1} className="mt-10 flex justify-center">
            <div
              role="group"
              aria-label="Chọn chế độ hiển thị giá"
              className="inline-flex flex-wrap justify-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.03] p-1 backdrop-blur-md"
            >
              {(
                [
                  ['active', 'ACTIVE · 100%'],
                  ['shutoff', 'SHUTOFF · 20%'],
                  ['monthly', 'Ước tính 30 ngày'],
                ] as const
              ).map(([mode, label]) => {
                const selected = viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={`relative rounded-lg px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                      selected ? 'text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="pricing-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-cyan-300 to-sky-400"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          </Reveal>

          {/* Flavor Rate Cards */}
          <StaggerGroup className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5" stagger={0.07}>
            {FLAVORS.map((flavor) => {
              const price = displayPrice(flavor.active);
              const isFeatured = 'featured' in flavor && flavor.featured;
              return (
                <StaggerItem key={flavor.name}>
                  <SpotlightCard
                    className={`flex h-full flex-col justify-between p-5 ${
                      isFeatured ? 'ring-1 ring-cyan-400/40' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-white">{flavor.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            isFeatured
                              ? 'bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/30'
                              : 'bg-white/[0.06] text-slate-400'
                          }`}
                        >
                          {flavor.tag}
                        </span>
                      </div>

                      <div className="mt-5">
                        <div className="font-display text-2xl font-bold tabular-nums tracking-tight text-white">
                          {price.amount}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-cyan-300/80">
                          {price.unit}
                        </div>
                      </div>
                    </div>

                    <ul className="mt-6 space-y-2 border-t border-white/[0.07] pt-4 text-xs text-slate-400">
                      <li className="flex items-center justify-between">
                        <span>CPU</span>
                        <span className="font-mono text-slate-200">{flavor.vcpu}</span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>RAM</span>
                        <span className="font-mono text-slate-200">{flavor.ram}</span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>Ổ đĩa gốc</span>
                        <span className="font-mono text-slate-200">{flavor.disk}</span>
                      </li>
                    </ul>
                  </SpotlightCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>

          {/* Add-on Resources Strip */}
          <Reveal delay={0.12} className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              {
                icon: Database,
                label: 'Volume Cinder gắn vào VM',
                value: '25 ₫ / GB / giờ',
                note: 'Cộng theo dung lượng thực gắn trên instance',
              },
              {
                icon: Globe2,
                label: 'Địa chỉ Floating IP',
                value: '350 ₫ / IP / giờ',
                note: 'Áp dụng cho VM có gắn IP công cộng',
              },
              {
                icon: Cpu,
                label: 'Trạng thái BUILD & ERROR',
                value: '0 ₫ (Miễn phí)',
                note: 'Worker tự động bỏ qua, không phát sinh cước',
              },
            ].map((addon) => {
              const Icon = addon.icon;
              return (
                <div
                  key={addon.label}
                  className="flex items-center gap-3.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3.5"
                >
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-[#0a1222] text-cyan-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-xs font-medium text-slate-300">{addon.label}</span>
                      <span className="font-mono text-xs font-semibold text-white">{addon.value}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{addon.note}</p>
                  </div>
                </div>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* Social Proof / Trust Signals & Verified Evidence */}
      <section id="proof" className="relative border-t border-white/[0.06] py-24 sm:py-32">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(14,165,233,0.09),transparent)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Kiểm chứng thực tế"
            title="Được kiểm nghiệm trên"
            highlight="DevStack thật."
            subtitle="Không chỉ dừng ở giao diện mẫu — từng dòng cước, cơ chế cô lập project và đối khớp UUID đều đã vượt qua bài kiểm thử tự động và nghiệm thu trên cụm OpenStack thực tế."
          />

          {/* 4 High-Contrast Trust Metric Tiles */}
          <StaggerGroup className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" stagger={0.08}>
            {METRICS.map((metric) => (
              <StaggerItem key={metric.label}>
                <SpotlightCard className="h-full p-6">
                  <div className="font-display text-4xl font-extrabold tabular-nums tracking-[-0.04em] text-white">
                    {metric.value}
                  </div>
                  <div className="mt-2 text-sm font-semibold text-cyan-300">{metric.label}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{metric.detail}</p>
                </SpotlightCard>
              </StaggerItem>
            ))}
          </StaggerGroup>

          {/* Verified DevStack Evidence Strip */}
          <Reveal delay={0.12} className="mt-6">
            <div className="overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-950/30 via-[#0a1324] to-[#080f1d] p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Biên bản nghiệm thu DevStack thật · 11/12/2026
                  </div>
                  <h3 className="mt-3.5 font-display text-lg font-semibold text-white sm:text-xl">
                    Đối khớp 100% giữa StrataCloud Portal, Python Worker và OpenStack Horizon
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Đã khởi tạo <span className="font-mono text-xs text-slate-200">sme-web-0355c2</span>{' '}
                    (UUID <span className="font-mono text-xs text-emerald-300">15534bec-5f34-4e56-ad61-ab426591be83</span>)
                    trên project <span className="font-mono text-xs text-slate-200">devstack-alt</span>, chạy
                    lại worker 2 lần ghi nhận 0 dòng trùng, lập hóa đơn <span className="font-mono text-xs text-cyan-300">SC-DAC0C4E8</span>{' '}
                    (2.592 ₫ gồm VAT mẫu 8%), xuất CSV và xác nhận cô lập chéo giữa 2 project.
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2.5 lg:flex-col">
                  {[
                    '8/8 pytest Backend đạt',
                    '9/9 Node Test Billing Engine đạt',
                    '2-Project Cross-Tenant HTTP 404',
                  ].map((badge) => (
                    <span
                      key={badge}
                      className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#050811]/75 px-3.5 py-2 text-xs font-medium text-slate-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          {/* Target Personas Grid */}
          <StaggerGroup className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" stagger={0.08}>
            {PERSONAS.map((persona) => {
              const Icon = persona.icon;
              return (
                <StaggerItem key={persona.role}>
                  <div className="h-full rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 transition-colors hover:border-white/[0.15] hover:bg-white/[0.04]">
                    <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0b1324] text-cyan-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-4 font-display text-sm font-semibold text-white">
                      {persona.role}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">{persona.benefit}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>
    </>
  );
}
