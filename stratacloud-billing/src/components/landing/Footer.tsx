import { Cloud } from 'lucide-react';

export function Footer({ onOpenPortal }: { onOpenPortal: () => void }) {
  return (
    <footer className="border-t border-white/[0.07] bg-[#04060d]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <a href="#top" className="inline-flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 via-sky-500 to-indigo-600 text-white">
                <Cloud className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="font-display text-base font-bold tracking-[-0.04em] text-white">
                Strata<span className="text-cyan-400">Cloud</span>
              </span>
            </a>
            <p className="mt-3.5 max-w-sm text-xs leading-relaxed text-slate-400">
              Cổng VPS tự phục vụ và đối soát chi phí trên nền tảng OpenStack dành cho doanh nghiệp
              vừa và nhỏ. Quản trị máy ảo, theo dõi mức sử dụng và kiểm chứng từng UUID với Horizon.
            </p>
            <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px] text-slate-500">
              <span className="rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1">
                React 19
              </span>
              <span className="rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1">
                Flask API
              </span>
              <span className="rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1">
                OpenStack SDK
              </span>
              <span className="rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1">
                SQLite Ledger
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Sản phẩm
              </h4>
              <ul className="mt-3.5 space-y-2.5 text-xs text-slate-400">
                <li>
                  <a href="#features" className="transition-colors hover:text-white">
                    Tính năng cốt lõi
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="transition-colors hover:text-white">
                    Quy trình 3 bước
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="transition-colors hover:text-white">
                    Bảng giá tham chiếu
                  </a>
                </li>
                <li>
                  <a href="#proof" className="transition-colors hover:text-white">
                    Kiểm chứng DevStack
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Hạ tầng
              </h4>
              <ul className="mt-3.5 space-y-2.5 text-xs text-slate-400">
                <li>
                  <a
                    href="https://docs.openstack.org/nova/latest/"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    OpenStack Nova
                  </a>
                </li>
                <li>
                  <a
                    href="https://docs.openstack.org/keystone/latest/"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Keystone Identity
                  </a>
                </li>
                <li>
                  <a
                    href="https://docs.openstack.org/horizon/latest/"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Horizon Dashboard
                  </a>
                </li>
                <li>
                  <a
                    href="https://docs.openstack.org/openstacksdk/latest/"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    OpenStack SDK
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Tài nguyên
              </h4>
              <ul className="mt-3.5 space-y-2.5 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={onOpenPortal}
                    className="transition-colors hover:text-white"
                  >
                    Đăng nhập Portal
                  </button>
                </li>
                <li>
                  <a
                    href="https://github.com/Minhwritecode/cloud-portal-billing"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Kho mã nguồn GitHub
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/Minhwritecode/cloud-portal-billing/blob/main/docs/setup.md"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Hướng dẫn cài đặt
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/Minhwritecode/cloud-portal-billing/issues/new?title=Yeu+cau+demo+StrataCloud"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Yêu cầu demo
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/[0.06] pt-6 text-[11px] text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} StrataCloud Billing · Case study cổng VPS OpenStack cho SME.</p>
          <p>
            VM, Nova/Horizon và sổ cước là dữ liệu thật ở chế độ Real; VAT 8% & thanh toán phục vụ
            trình diễn.
          </p>
        </div>
      </div>
    </footer>
  );
}
