import { useEffect, useState } from 'react';
import { api, money, type History } from '../lib/portal';

export function BillingView() {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    api<History>('/billing').then(d => { if (active) { setData(d); setError(''); } })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [revision]);
  return <section className="space-y-4">
    <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Lịch sử phí</h2>
      <button className="primary" onClick={() => setRevision(n => n + 1)}>Làm mới</button></div>
    {error && <p role="alert">{error}</p>}
    {data && <><p className="panel p-5">Tổng phí project <strong className="ml-3">{money(data.totalVnd)}</strong></p>
      <div className="panel overflow-auto"><table><thead><tr>{['Kỳ (UTC)', 'Máy ảo', 'Trạng thái', 'Compute', 'Storage', 'Network', 'Tổng'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.entries.map(e => <tr key={e.cycleWindow + e.instanceId}><td>{e.cycleWindow.replace('T',' ').slice(0,16)}</td>
          <td>{e.instanceName}<small>{e.instanceId}</small></td><td>{e.vmStatus}</td>
          {[e.computeVnd,e.storageVnd,e.networkVnd,e.totalVnd].map((v,i) => <td key={i}>{money(v)}</td>)}</tr>)}</tbody></table>
        {!data.entries.length && <p className="p-5 text-slate-500">Project chưa có giao dịch.</p>}</div></>}
  </section>;
}
