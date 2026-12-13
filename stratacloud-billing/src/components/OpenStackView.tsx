import { useEffect, useState, type FormEvent } from 'react';
import { Play, PowerOff, Trash2, Terminal, Plus } from 'lucide-react';
import { api, money, type Catalog, type Vm } from '../lib/portal';

export function OpenStackView() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [vms, setVms] = useState<Vm[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [listError, setListError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await api<Vm[]>('/vms');
        if (active) { setVms(result); setLoaded(true); setListError(''); }
      } catch (e) { if (active) setListError(String(e)); }
      finally { if (active) timer = setTimeout(poll, 5000); }
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [revision]);

  useEffect(() => {
    if (!creating) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) setCreating(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [creating, busy]);

  async function openForm() {
    setError(''); setBusy(true);
    try { setCatalog(await api<Catalog>('/catalog')); setCreating(true); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true); setError('');
    try { await api('/vms', data); setCreating(false); setRevision(n => n + 1); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function action(vm: Vm, kind: string) {
    if (kind === 'delete' && !window.confirm('Xóa VM ' + vm.name + '?')) return;
    setError(''); setBusy(true); setDetail('');
    const url = '/vms/' + vm.id;
    try {
      if (kind === 'console') setDetail((await api<{output: string}>(url + '/console')).output || 'Console chưa có dữ liệu.');
      else if (kind === 'detail') {
        const info = await api<Vm>(url);
        setDetail([info.name, info.id, info.status, info.flavor, ...info.addresses].join('\n'));
      } else { await api(url + '/actions', {action: kind}); setRevision(n => n + 1); }
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <div className="flex justify-between items-center gap-3"><h2 className="text-xl font-semibold">Máy ảo OpenStack</h2>
      <button className="primary" disabled={busy} onClick={openForm}><Plus size={16}/> Tạo VM</button></div>
    {listError && <p role="alert">{listError}</p>}
    {!creating && error && <p role="alert">{error}</p>}
    <div className="panel overflow-auto"><table><thead><tr><th>Máy ảo</th><th>Flavor</th><th>Địa chỉ IP</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{vms.map(vm => <tr key={vm.id}>
        <td><button className="text-blue-700 font-medium" onClick={() => action(vm, 'detail')}>{vm.name}</button><small>{vm.id}</small></td>
        <td>{vm.flavor}</td><td>{vm.addresses.join(', ') || '—'}</td><td>{vm.status}</td>
        <td><div className="flex gap-2">
          {vm.status === 'ACTIVE' && <button aria-label={'Tắt ' + vm.name} disabled={busy} onClick={() => action(vm,'stop')}><PowerOff size={16}/></button>}
          {vm.status === 'SHUTOFF' && <button aria-label={'Bật ' + vm.name} disabled={busy} onClick={() => action(vm,'start')}><Play size={16}/></button>}
          <button aria-label={'Console ' + vm.name} disabled={busy} onClick={() => action(vm,'console')}><Terminal size={16}/></button>
          <button aria-label={'Xóa ' + vm.name} disabled={busy} onClick={() => action(vm,'delete')}><Trash2 size={16}/></button>
        </div></td>
      </tr>)}</tbody></table>
      {!vms.length && !listError && <p className="p-5 text-slate-500">{loaded ? 'Project chưa có máy ảo.' : 'Đang tải máy ảo…'}</p>}
    </div>
    {detail && <div className="panel p-5"><button className="float-right" onClick={() => setDetail('')}>Đóng</button><pre className="overflow-auto">{detail}</pre></div>}
    {creating && catalog && (() => {
      const pricedFlavors = catalog.flavors.filter(f => f.hourlyRateVnd !== null);
      const canSubmit = !busy && pricedFlavors.length > 0 && catalog.images.length > 0 && catalog.networks.length > 0;
      return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4">
      <form role="dialog" aria-modal="true" aria-labelledby="create-vm-title" onSubmit={create} className="panel w-full max-w-lg p-6 space-y-4">
        <h2 id="create-vm-title" className="text-lg font-semibold">Tạo máy ảo</h2>
        <label>Tên máy ảo<input name="name" required maxLength={128} autoFocus/></label>
        <label>Image<select name="imageId" required>{catalog.images.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
        <label>Flavor<select name="flavorId" required>{pricedFlavors.map(f => <option key={f.id} value={f.id}>{f.name} · {money(f.hourlyRateVnd!)}/giờ</option>)}</select></label>
        <label>Network<select name="networkId" required defaultValue={catalog.networks.find(n => n.name === 'private')?.id}>{catalog.networks.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
        {!pricedFlavors.length && <p role="alert">Project chưa có flavor nào được cấu hình đơn giá.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setCreating(false)}>Hủy</button>
          <button className="primary" disabled={!canSubmit}>{busy ? 'Đang gửi…' : 'Tạo máy ảo'}</button></div>
      </form></div>;
    })()}
  </section>;
}
