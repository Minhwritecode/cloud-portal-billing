import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Cloud, Layers3, LockKeyhole, Server } from 'lucide-react';
import { api, type Session } from '../lib/portal';

export function Brand() {
  return <span className="sc-brand"><span className="sc-mark"><Cloud size={23}/></span><span>Strata<b>Cloud</b></span></span>;
}

export function AccessView({ onLogin, initialError }: { onLogin: (s: Session) => void; initialError: string }) {
  const [canRegister, setCanRegister] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  useEffect(() => {
    api<{canRegister: boolean}>('/access').then(result => setCanRegister(result.canRegister))
      .catch(e => setError(String(e)));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try { onLogin(await api<Session>(register ? '/register' : '/login', fields)); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  return <div className="sc-access">
    <header><Brand/><span className="sc-platform">OpenStack Cloud Portal</span></header>
    <main className="sc-entry">
      <section className="sc-intro">
        <span className="sc-platform"><Layers3 size={16}/> Cổng dịch vụ VPS</span>
        <h1>Hạ tầng của bạn.<br/><em>Chi phí rõ ràng.</em></h1>
        <p>Khởi tạo máy ảo, quản lý tài nguyên OpenStack và đối chiếu từng khoản phí trong cùng một project.</p>
        <div className="sc-workflow"><Server size={17}/> Máy ảo <ArrowRight size={15}/> Sử dụng <ArrowRight size={15}/> Hóa đơn</div>
      </section>
      <section className="sc-auth-card">
        <div className="sc-auth-icon"><LockKeyhole size={23}/></div>
        <h2>{register ? 'Tạo tài khoản lab' : 'Đăng nhập'}</h2>
        <p>{register ? 'Tài khoản mới có một project mô phỏng riêng.' : 'Truy cập không gian làm việc của bạn.'}</p>
        <form onSubmit={submit} key={String(register)}>
          <label>Tên đăng nhập<input name="username" autoComplete="username" minLength={register ? 3 : 1} required/></label>
          <label>Mật khẩu<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} required/></label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{register ? 'Tạo tài khoản' : 'Đăng nhập'} <ArrowRight size={16}/></button>
        </form>
        {canRegister && <button className="sc-alternate" disabled={busy} onClick={() => { setRegister(!register); setError(''); }}>
          {register ? 'Đã có tài khoản? Đăng nhập' : 'Tạo tài khoản dùng thử'}
        </button>}
      </section>
    </main>
  </div>;
}
