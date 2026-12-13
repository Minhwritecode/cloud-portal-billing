import { useEffect, useState, type FormEvent, type RefObject } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, LockKeyhole, Shield, Sparkles } from 'lucide-react';
import { api, type Session } from '../../lib/portal';

export function BottomCtaAndAuth({
  canRegister,
  backendOffline = false,
  authMode,
  onAuthModeChange,
  onLogin,
  initialError,
  usernameInputRef,
}: {
  canRegister: boolean;
  backendOffline?: boolean;
  authMode: 'login' | 'register';
  onAuthModeChange: (mode: 'login' | 'register') => void;
  onLogin: (session: Session) => void;
  initialError: string;
  usernameInputRef: RefObject<HTMLInputElement | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  const isRegister = canRegister && authMode === 'register';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const session = await api<Session>(isRegister ? '/register' : '/login', fields);
      onLogin(session);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="access" className="relative border-t border-white/[0.06] py-24 sm:py-32">
      {/* Ambient bottom glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[520px] bg-[radial-gradient(ellipse_75%_60%_at_50%_100%,rgba(56,189,248,0.16),rgba(79,70,229,0.08)_45%,transparent_75%)]"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-gradient-to-br from-[#0c1529]/95 via-[#080f1f]/95 to-[#060a14]/95 p-6 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-10 lg:p-14">
          <div className="sc-hairline-top absolute inset-x-0 top-0 h-px" />

          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Conversion Copy */}
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                {backendOffline
                  ? 'Bản xem trước giao diện · Khởi chạy Flask cổng 8000 để đăng nhập'
                  : canRegister
                    ? 'Chế độ Mock Lab · Tự tạo project dùng thử ngay'
                    : 'Chế độ OpenStack Real · Xác thực theo Project Keystone'}
              </div>

                <h2 className="mt-5 font-display text-3xl font-bold tracking-[-0.035em] text-white sm:text-4xl lg:text-[2.6rem] lg:leading-[1.12]">
                  Sẵn sàng làm chủ hạ tầng và{' '}
                  <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-indigo-400 bg-clip-text text-transparent">
                    chi phí đám mây?
                  </span>
                </h2>

                <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-400">
                  Đăng nhập vào không gian làm việc của project hoặc khởi tạo tài khoản dùng thử để
                  trải nghiệm ngay quy trình cấp phát VM, theo dõi usage và lập hóa đơn đối soát.
                </p>

                <ul className="mt-7 space-y-3 text-sm text-slate-300">
                  {[
                    'Khởi tạo VPS từ danh mục OpenStack chỉ trong vài giây.',
                    'Mỗi project có sổ phí, lịch sử usage và chứng từ cô lập hoàn toàn.',
                    'Đăng xuất bất cứ lúc nào — dữ liệu sổ cước SQLite luôn được bảo toàn.',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Right Live Portal Auth Card */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-white/[0.11] bg-[#060b16]/90 p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <div className="grid h-11 w-11 place-items-center rounded-xl border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
                      <LockKeyhole className="h-5 w-5" />
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-400">
                      <Shield className="h-3 w-3 text-emerald-400" />
                      Session + CSRF Protected
                    </span>
                  </div>

                  <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-white">
                    {isRegister ? 'Tạo tài khoản lab' : 'Đăng nhập Portal'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {isRegister
                      ? 'Tài khoản mới tự động nhận một project mô phỏng riêng biệt.'
                      : 'Truy cập không gian làm việc và sổ cước project của bạn.'}
                  </p>

                  <form onSubmit={handleSubmit} key={String(isRegister)} className="mt-6 space-y-4">
                    <div>
                      <label
                        htmlFor="portal-username"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Tên đăng nhập
                      </label>
                      <input
                        id="portal-username"
                        ref={usernameInputRef}
                        name="username"
                        autoComplete="username"
                        minLength={isRegister ? 3 : 1}
                        placeholder={isRegister ? 'vd: alice-sme (từ 3 ký tự)' : 'Nhập tên đăng nhập'}
                        required
                        className="mt-1.5 block w-full rounded-xl border border-white/[0.12] bg-[#0b1324] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-cyan-400/60 focus:bg-[#0e182e] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-password"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Mật khẩu
                      </label>
                      <input
                        id="portal-password"
                        type="password"
                        name="password"
                        autoComplete={isRegister ? 'new-password' : 'current-password'}
                        minLength={isRegister ? 8 : 1}
                        placeholder={isRegister ? 'Tối thiểu 8 ký tự' : 'Nhập mật khẩu'}
                        required
                        className="mt-1.5 block w-full rounded-xl border border-white/[0.12] bg-[#0b1324] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-cyan-400/60 focus:bg-[#0e182e] focus:outline-none"
                      />
                    </div>

                    {error && (
                      <p
                        role="alert"
                        className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                      >
                        {error}
                      </p>
                    )}

                    <motion.button
                      type="submit"
                      disabled={busy}
                      whileHover={busy ? undefined : { y: -1 }}
                      whileTap={busy ? undefined : { scale: 0.985 }}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-[0_12px_30px_-10px_rgba(56,189,248,0.65)] transition-opacity hover:opacity-95 disabled:opacity-50"
                    >
                      {isRegister ? 'Tạo tài khoản' : 'Đăng nhập'}
                      <ArrowRight className="h-4 w-4" />
                    </motion.button>
                  </form>

                  {canRegister && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        onAuthModeChange(isRegister ? 'login' : 'register');
                        setError('');
                      }}
                      className="mt-4 w-full rounded-lg py-2 text-center text-xs font-medium text-cyan-300 transition-colors hover:bg-white/[0.04] hover:text-cyan-200"
                    >
                      {isRegister ? 'Đã có tài khoản? Đăng nhập' : 'Tạo tài khoản dùng thử'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
      </div>
    </section>
  );
}
