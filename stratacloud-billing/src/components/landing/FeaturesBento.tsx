import {
  Database,
  FileSpreadsheet,
  GitCompareArrows,
  Layers3,
  LockKeyhole,
  Server,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import {
  SectionHeading,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from './MotionPrimitives';

export function FeaturesBento() {
  return (
    <section id="features" className="relative py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Kiến trúc cốt lõi"
          title="Hạ tầng OpenStack và sổ cước trong"
          highlight="một không gian thống nhất."
          subtitle="Thiết kế cho đội ngũ SME và nhà vận hành VPS cần tốc độ cấp phát tự phục vụ nhưng vẫn giữ nguyên kỷ luật phân quyền và đối soát tài chính."
        />

        <StaggerGroup className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-12">
          {/* Card 1: Large (7 cols) - Self-Service OpenStack Provisioning */}
          <StaggerItem className="md:col-span-7">
            <SpotlightCard className="h-full p-6 sm:p-7">
              <div className="flex h-full flex-col justify-between gap-6">
                <div>
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
                    <Server className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-white">
                    Cấp phát VPS tự phục vụ qua OpenStack SDK
                  </h3>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
                    Đọc trực tiếp danh mục Image (Glance), Flavor (Nova) và Mạng (Neutron) của từng
                    project. Người dùng tự tạo, bật, tắt, xóa máy ảo và đọc console log mà không cần
                    gửi ticket thủ công.
                  </p>
                </div>

                {/* Mini visual architecture strip */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {[
                    { service: 'Glance', label: 'Image hệ điều hành', value: 'CirrOS · Ubuntu' },
                    { service: 'Nova', label: 'Cấu hình có giá', value: 'm1.tiny → c2.xlarge' },
                    { service: 'Neutron', label: 'Mạng project', value: 'private · Floating IP' },
                  ].map((item) => (
                    <div
                      key={item.service}
                      className="rounded-xl border border-white/[0.07] bg-[#050811]/75 p-3.5"
                    >
                      <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                        {item.service}
                      </span>
                      <p className="mt-1 text-xs font-medium text-white">{item.value}</p>
                      <span className="mt-0.5 block text-[11px] text-slate-500">{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>

          {/* Card 2: Large (5 cols) - Idempotent UTC Ledger */}
          <StaggerItem className="md:col-span-5">
            <SpotlightCard className="h-full p-6 sm:p-7">
              <div className="flex h-full flex-col justify-between gap-6">
                <div>
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-400/10 text-indigo-300">
                    <Database className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-white">
                    Sổ cước UTC chống ghi trùng
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Ràng buộc khóa chính duy nhất theo từng project, UUID và đầu giờ UTC. Worker có
                    thể chạy lại nhiều lần mà tuyệt đối không phát sinh khoản trùng; lịch sử vẫn
                    được bảo toàn kể cả sau khi xóa VM.
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.07] bg-[#050811]/85 p-3.5 font-mono text-[11px] leading-relaxed">
                  <div className="text-slate-500">-- SQLite ledger schema</div>
                  <div className="mt-1 text-cyan-300">
                    PRIMARY KEY(scope, vm_id, period)
                  </div>
                  <div className="mt-0.5 text-emerald-300">
                    ON CONFLICT DO NOTHING
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>

          {/* Card 3: 4 cols - Keystone Project Isolation */}
          <StaggerItem className="md:col-span-4">
            <SpotlightCard className="h-full p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">
                <LockKeyhole className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-white">
                Cô lập nghiêm ngặt theo Project
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Flask ánh xạ phiên đăng nhập với đúng <span className="font-mono text-xs text-slate-300">project_id</span> trên
                Keystone phía máy chủ. Mọi truy vấn UUID ngoài phạm vi project đều bị từ chối với{' '}
                <span className="font-mono text-xs text-emerald-300">HTTP 404</span>.
              </p>
            </SpotlightCard>
          </StaggerItem>

          {/* Card 4: 4 cols - Dynamic Pricing & SHUTOFF Discount */}
          <StaggerItem className="md:col-span-4">
            <SpotlightCard className="h-full p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <SlidersHorizontal className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-white">
                Định giá theo giờ hiệu lực & SHUTOFF 20%
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Máy đang tắt chỉ tính <strong className="text-slate-200">20% phí compute</strong>; trạng
                thái <span className="font-mono text-xs text-slate-300">BUILD</span> và{' '}
                <span className="font-mono text-xs text-slate-300">ERROR</span> bằng 0. Quản trị viên lên
                lịch đơn giá mới từ một giờ UTC tương lai mà không làm lệch sổ cũ.
              </p>
            </SpotlightCard>
          </StaggerItem>

          {/* Card 5: 4 cols - Monthly Invoices & CSV */}
          <StaggerItem className="md:col-span-4">
            <SpotlightCard className="h-full p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10 text-sky-300">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-white">
                Chứng từ tháng & Xuất CSV theo UUID
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Mỗi khoản phí chỉ được gom vào hóa đơn đúng một lần qua bảng{' '}
                <span className="font-mono text-xs text-slate-300">invoiced_charges</span>. Xuất file CSV
                đầy đủ kỳ UTC, UUID, trạng thái và tích hợp mô phỏng ví, kho, báo cáo ngân sách.
              </p>
            </SpotlightCard>
          </StaggerItem>

          {/* Card 6: Wide (12 cols) - Dual Mode Mock & Real */}
          <StaggerItem className="md:col-span-12">
            <SpotlightCard className="p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-xl">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-300">
                    <GitCompareArrows className="h-4 w-4" />
                    <span>Kiến trúc Adapter 2 chế độ</span>
                  </div>
                  <h3 className="mt-2.5 font-display text-xl font-semibold tracking-tight text-white">
                    Trải nghiệm tức thì ở Mock Lab, triển khai mượt lên DevStack thật
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Chạy thử toàn bộ luồng tạo VM, tính cước, xuất hóa đơn trên máy cá nhân với SQLite
                    nhờ <span className="font-mono text-xs text-cyan-300">OPENSTACK_MODE=mock</span>, sau đó
                    chuyển sang cụm OpenStack thực tế chỉ bằng một biến môi trường và file{' '}
                    <span className="font-mono text-xs text-slate-300">clouds.yaml</span>.
                  </p>
                </div>

                <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.08] bg-[#050811]/80 px-4 py-3.5">
                    <div className="flex items-center gap-2 font-mono text-xs text-cyan-300">
                      <Layers3 className="h-3.5 w-3.5" />
                      <span>OPENSTACK_MODE=mock</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Tự đăng ký project lab · Không cần hạ tầng cụm
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-400/20 bg-emerald-950/20 px-4 py-3.5">
                    <div className="flex items-center gap-2 font-mono text-xs text-emerald-300">
                      <Terminal className="h-3.5 w-3.5" />
                      <span>OPENSTACK_MODE=real</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Keystone named cloud · Nova, Glance, Neutron, Cinder
                    </p>
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>
        </StaggerGroup>
      </div>
    </section>
  );
}
