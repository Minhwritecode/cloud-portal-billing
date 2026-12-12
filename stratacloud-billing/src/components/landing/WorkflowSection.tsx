import { Activity, CheckCircle2, Server } from 'lucide-react';
import {
  SectionHeading,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from './MotionPrimitives';

const STEPS = [
  {
    number: '01',
    title: 'Chọn cấu hình & Khởi tạo VM',
    description:
      'Người dùng đăng nhập vào đúng project của mình, chọn Image, Flavor đã có đơn giá và Mạng từ danh mục OpenStack. Flask gọi Nova API và trả về UUID, IP, Console log ngay trên trình duyệt.',
    icon: Server,
    accent: 'text-cyan-300 border-cyan-400/25 bg-cyan-400/10',
    snippetTitle: 'POST /api/vms → 201 Created',
    snippetLines: [
      'name: "sme-web-0355c2"',
      'flavor: "m1.tiny" · image: "CirrOS"',
      'status: "ACTIVE" · network: "private"',
    ],
  },
  {
    number: '02',
    title: 'Worker lấy mẫu & Chốt sổ UTC',
    description:
      'Tiến trình Python billing.worker quét định kỳ mỗi 60 giây, cộng dồn thời gian quan sát ACTIVE/SHUTOFF và ghi đúng 1 giao dịch compute, storage (Cinder), network (Floating IP) cho mỗi giờ UTC.',
    icon: Activity,
    accent: 'text-indigo-300 border-indigo-400/25 bg-indigo-400/10',
    snippetTitle: 'python -m billing.worker --loop',
    snippetLines: [
      '2026-12-11T09:00Z → +1.200 ₫ (ACTIVE)',
      '2026-12-11T09:01Z → 0 giao dịch mới',
      'meter_samples updated · idempotent OK',
    ],
  },
  {
    number: '03',
    title: 'Đối chiếu Horizon & Xuất hóa đơn',
    description:
      'Khi chốt tháng UTC, hệ thống tự gom các dòng cước chưa lập hóa đơn, đính kèm UUID máy ảo để nhà vận hành so khớp 1:1 trên OpenStack Horizon và tải file CSV bàn giao cho kế toán.',
    icon: CheckCircle2,
    accent: 'text-emerald-300 border-emerald-400/25 bg-emerald-400/10',
    snippetTitle: 'Invoice SC-DAC0C4E8 · CSV Ready',
    snippetLines: [
      'uuid: 15534bec-5f34-4e56-ad61-ab426591be83',
      'subtotal: 2.400 ₫ · VAT 8%: 192 ₫',
      'total: 2.592 ₫ · Horizon match: 100%',
    ],
  },
] as const;

export function WorkflowSection() {
  return (
    <section id="workflow" className="relative border-t border-white/[0.06] py-24 sm:py-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/35 to-transparent"
      />

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Quy trình khép kín"
          title="Từ yêu cầu cấp máy đến chứng từ đối soát trong"
          highlight="3 bước rõ ràng."
          subtitle="Loại bỏ quy trình gửi ticket thủ công và bảng tính rời rạc. Mọi thao tác hạ tầng đều liên kết chặt chẽ với sổ phí theo thời gian thực."
        />

        <div className="relative mt-16">
          {/* Desktop horizontal connector line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-11 right-12 left-12 hidden h-px bg-gradient-to-r from-cyan-400/30 via-indigo-400/35 to-emerald-400/30 lg:block"
          />

          <StaggerGroup className="grid grid-cols-1 gap-6 lg:grid-cols-3" stagger={0.12}>
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <StaggerItem key={step.number}>
                  <SpotlightCard className="flex h-full flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center justify-between">
                        <div
                          className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${step.accent}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="font-mono text-xs font-semibold tracking-widest text-slate-500">
                          BƯỚC {step.number}
                        </span>
                      </div>

                      <h3 className="mt-5 font-display text-lg font-semibold tracking-tight text-white">
                        {step.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
                        {step.description}
                      </p>
                    </div>

                    <div className="mt-6 rounded-xl border border-white/[0.07] bg-[#050811]/85 p-3.5 font-mono text-[11px]">
                      <div className="mb-2 border-b border-white/[0.06] pb-1.5 text-[10px] text-slate-400">
                        {step.snippetTitle}
                      </div>
                      <div className="space-y-1 text-slate-300">
                        {step.snippetLines.map((line) => (
                          <div key={line} className="truncate">
                            {line}
                          </div>
                        ))}
                      </div>
                    </div>
                  </SpotlightCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </div>
    </section>
  );
}
