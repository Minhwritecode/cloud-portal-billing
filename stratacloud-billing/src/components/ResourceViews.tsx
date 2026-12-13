import { useEffect, useState, type FormEvent } from 'react';
import { Cpu, Database, Globe2, RefreshCw, Clock3 } from 'lucide-react';
import { api, money, type Catalog } from '../lib/portal';

interface RateSheet {
  rates: { flavor: string; active: number; shutoff: number }[];
  scheduled: { flavor: string; hourlyVnd: number; effectiveAt: string }[];
  volume: number; floatingIp: number;
}
interface Observation {
  id: string; name: string; status: string; observed: number; activeSeconds: number; shutoffSeconds: number;
}

function useResource<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    api<T>(path).then(value => { if (active) { setData(value); setError(''); } })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [path, revision]);
  return { data, error, reload: () => setRevision(v => v + 1) };
}

export function PricingView({ admin }: { admin: boolean }) {
  const { data, error, reload } = useResource<RateSheet>('/pricing');
  const [flavors, setFlavors] = useState<Catalog['flavors']>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (admin) api<Catalog>('/catalog').then(c => setFlavors(c.flavors)).catch(e => setMessage(String(e)));
  }, [admin]);
  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rawTime = String(form.get('time') ?? '').trim();
    const normalizedHour = rawTime.length >= 13 ? `${rawTime.slice(0, 13)}:00` : rawTime;
    try {
      await api('/pricing', {
        flavor: form.get('flavor'),
        hourlyVnd: Math.trunc(Number(form.get('rate'))),
        effectiveAt: normalizedHour,
      });
      setMessage('Đã lưu đơn giá theo giờ hiệu lực.'); reload();
    } catch (e) { setMessage(String(e)); }
  }
  return <section className="space-y-5"><div className="sc-heading"><h1>Bảng giá VPS</h1><p>Đơn giá đang áp dụng cho từng giờ UTC, tính bằng đồng Việt Nam.</p></div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Đang tải bảng giá…</p>}
    {data && <>
      <div className="sc-facts">
        <div><Cpu/><span>Compute khi tắt máy<strong>20% giá ACTIVE</strong></span></div>
        <div><Database/><span>Volume gắn với VM<strong>{money(data.volume)} / GB / giờ</strong></span></div>
        <div><Globe2/><span>VM có floating IP<strong>{money(data.floatingIp)} / giờ</strong></span></div>
      </div>
      <div className="panel overflow-auto"><table><thead><tr><th>Flavor</th><th>ACTIVE / giờ</th><th>SHUTOFF / giờ</th></tr></thead>
        <tbody>{data.rates.map(r => <tr key={r.flavor}><td>{r.flavor}</td><td>{money(r.active)}</td><td>{money(r.shutoff)}</td></tr>)}</tbody></table></div>
      {data.scheduled.length > 0 && <section className="panel p-5"><h2>Đơn giá sắp áp dụng</h2><ul>{data.scheduled.map(r =>
        <li key={r.flavor + r.effectiveAt}>{r.flavor} · {money(r.hourlyVnd)} / giờ · {r.effectiveAt.slice(0,16).replace('T',' ')} UTC</li>)}</ul></section>}
      {admin && <form onSubmit={schedule} className="panel p-5 space-y-3"><h2>Đặt giá compute theo giờ hiệu lực</h2><p>Áp dụng cho các project trong cùng môi trường.</p>
        <div className="sc-form-grid"><label>Flavor<select name="flavor" required>{flavors.map(f => <option key={f.id}>{f.name}</option>)}</select></label>
        <label>Đơn giá ACTIVE (đ/giờ)<input type="number" name="rate" min="1" max="1000000000" required/></label>
        <label>Bắt đầu lúc (đầu giờ UTC)<input type="datetime-local" name="time" step="3600" required/></label></div>
        <button className="primary">Lưu đơn giá</button>{message && <p role="status">{message}</p>}</form>}
    </>}
  </section>;
}

function duration(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}

export function UsageView() {
  const { data, error, reload } = useResource<Observation[]>('/usage');
  return <section className="space-y-5"><div className="sc-view-title"><div className="sc-heading"><h1>Sử dụng tài nguyên</h1>
    <p>Thời gian ước tính giữa hai lần worker quan sát cùng trạng thái. Khoảng mất mẫu được bỏ qua. Sổ phí chốt riêng theo giờ UTC.</p></div>
    <button className="primary" onClick={reload}><RefreshCw size={15}/> Làm mới</button></div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Đang tải số liệu…</p>}
    {data && <div className="panel overflow-auto"><table><thead><tr><th>Máy ảo</th><th>Trạng thái gần nhất</th><th>ACTIVE (giờ:phút:giây)</th><th>SHUTOFF (giờ:phút:giây)</th><th>Quan sát lúc (UTC)</th></tr></thead>
      <tbody>{data.map(vm => <tr key={vm.id}><td>{vm.name}<small>{vm.id}</small></td><td>{vm.status === 'ABSENT' ? 'Không còn trong project' : vm.status}</td>
        <td>{duration(vm.activeSeconds)}</td><td>{duration(vm.shutoffSeconds)}</td><td>{new Date(vm.observed * 1000).toISOString().slice(0,19).replace('T',' ')}</td></tr>)}</tbody></table>
      {!data.length && <div className="sc-empty"><Clock3/>Chưa có mẫu sử dụng. Dữ liệu sẽ xuất hiện sau khi worker quan sát VM đầu tiên.</div>}</div>}
  </section>;
}

export function CatalogView() {
  const { data, error, reload } = useResource<Catalog>('/catalog');
  return <section className="space-y-5">
    <div className="sc-view-title"><div className="sc-heading"><h1>Danh mục OpenStack</h1>
      <p>Image, flavor và mạng mà bạn có thể chọn khi tạo máy trong project.</p></div>
      <button className="primary" onClick={reload}><RefreshCw size={15}/> Làm mới</button></div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Đang tải danh mục…</p>}
    {data && <>
      <div className="sc-facts">
        <div><Cpu/><span>Nova<strong>{data.flavors.length} flavor</strong></span></div>
        <div><Database/><span>Glance<strong>{data.images.length} image</strong></span></div>
        <div><Globe2/><span>Neutron<strong>{data.networks.length} mạng</strong></span></div>
      </div>
      <section className="panel overflow-auto"><h2 className="p-4 font-semibold">Cấu hình máy ảo</h2>
        <table><thead><tr><th>Flavor</th><th>vCPU</th><th>RAM (MB)</th><th>Đĩa (GB)</th><th>Compute / giờ</th></tr></thead>
          <tbody>{data.flavors.map(f => <tr key={f.id}><td>{f.name}</td><td>{f.vcpus}</td><td>{f.ramMb}</td><td>{f.diskGb}</td>
            <td>{f.hourlyRateVnd === null ? 'Chưa mở bán' : money(f.hourlyRateVnd)}</td></tr>)}</tbody></table>
        {!data.flavors.length && <p className="p-4">Chưa có flavor.</p>}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        {([['Image', data.images], ['Mạng', data.networks]] as const).map(([title, rows]) => <section className="panel p-5" key={title}>
          <h2 className="mb-2 font-semibold">{title}</h2><ul>{rows.map(r => <li className="border-t border-slate-100 py-2 break-all" key={r.id}>{r.name}<small>{r.id}</small></li>)}</ul>
          {!rows.length && <p>Chưa có tài nguyên.</p>}</section>)}
      </div>
    </>}
  </section>;
}
