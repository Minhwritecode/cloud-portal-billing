import { useEffect, useState, type FormEvent } from 'react';
import { PackagePlus, ArrowUpCircle, ArrowDownCircle, AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import { evaluateInventoryHealth } from '../lib/billingEngine';
import { formatMoney, formatShortDate } from '../lib/format';
import type { Locale } from '../lib/i18n';
import { translations } from '../lib/i18n';
import { api } from '../lib/portal';
import type { DashboardSnapshot, InventoryCategory } from '../lib/types';

interface InventoryViewProps {
  data: DashboardSnapshot;
  locale: Locale;
  onRefresh: () => Promise<void>;
  showAddModal: boolean;
  setShowAddModal: (open: boolean) => void;
}

export function InventoryView({
  data,
  locale,
  onRefresh,
  showAddModal,
  setShowAddModal,
}: InventoryViewProps) {
  const t = translations[locale].inventory;
  const currency = data.policy.currency;
  const rate = data.policy.usdExchangeRate;

  const [categoryFilter, setCategoryFilter] = useState<'all' | InventoryCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add SKU form
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('hardware_node');
  const [unit, setUnit] = useState('unit');
  const [currentStock, setCurrentStock] = useState(20);
  const [minThreshold, setMinThreshold] = useState(6);
  const [maxCapacity, setMaxCapacity] = useState(50);
  const [unitCostVnd, setUnitCostVnd] = useState(1_200_000);
  const [linkedResource, setLinkedResource] = useState('nova:compute-rack-01');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!showAddModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAddModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showAddModal, setShowAddModal]);

  const filtered = data.inventory.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.linkedOpenStackResource.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const summary = data.inventory.reduce(
    (acc, item) => {
      const ev = evaluateInventoryHealth(item);
      acc[ev.health] += 1;
      acc.totalRestockCost += ev.estimatedRestockCostVnd;
      return acc;
    },
    { optimal: 0, low: 0, critical: 0, totalRestockCost: 0 }
  );

  async function handleRestock(id: string, qty: number) {
    if (qty <= 0) return;
    setBusyId(id);
    setActionError(null);
    try {
      await api(`/inventory/${id}/restock`, {
        quantity: qty,
        reason: 'Smart reorder threshold replenishment',
      });
      await onRefresh();
    } catch (err) {
      setActionError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleConsume(id: string, qty: number) {
    setBusyId(id);
    setActionError(null);
    try {
      await api(`/inventory/${id}/consume`, {
        quantity: qty,
        reason: 'Manual branch allocation',
      });
      await onRefresh();
    } catch (err) {
      setActionError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddSku(e: FormEvent) {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) {
      setFormError(locale === 'vi' ? 'Vui lòng nhập mã SKU và tên hạng mục.' : 'SKU and name are required.');
      return;
    }
    setFormError(null);
    try {
      await api('/inventory', {
        sku: sku.trim(),
        name: name.trim(),
        category,
        unit,
        currentStock,
        reservedStock: 0,
        minThreshold,
        maxCapacity,
        dailyBurnRate: 1,
        unitCostVnd: Math.trunc(unitCostVnd),
        supplier: 'AnPhat Direct Procurement',
        linkedOpenStackResource: linkedResource,
        autoReorderEnabled: true,
      });
      setSku('');
      setName('');
      setShowAddModal(false);
      await onRefresh();
    } catch (err) {
      setFormError(String(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {t.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            {t.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          <PackagePlus className="w-4 h-4" />
          {translations[locale].topbar.addSku}
        </button>
      </div>

      {actionError && (
        <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
          {actionError}
        </p>
      )}

      {/* Health Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.healthOptimal}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {summary.optimal}
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.healthLow} / {t.healthCritical}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
              {summary.low + summary.critical}
            </div>
          </div>
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {locale === 'vi' ? 'Dự toán nhập bù thông minh' : 'Estimated Smart Reorder Cost'}
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatMoney(summary.totalRestockCost, currency, rate)}
          </div>
        </div>
      </div>

      {/* Category Filter + Inventory Table */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start">
            {(
              [
                ['all', t.catAll],
                ['compute_pool', t.catCompute],
                ['storage_pool', t.catStorage],
                ['network_pool', t.catNetwork],
                ['license_sku', t.catLicense],
                ['hardware_node', t.catHardware],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="SKU / OpenStack..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                <th className="py-3 px-6">{t.colSku}</th>
                <th className="py-3 px-4">{t.colLinked}</th>
                <th className="py-3 px-4 text-right">{t.colStock}</th>
                <th className="py-3 px-4 text-right">{t.colDepletion}</th>
                <th className="py-3 px-4">{t.colHealth}</th>
                <th className="py-3 px-6 text-right">{t.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.map((item) => {
                const ev = evaluateInventoryHealth(item);
                const reorderQty = ev.recommendedReorderQty > 0 ? ev.recommendedReorderQty : Math.max(2, Math.round(item.maxCapacity * 0.2));

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {item.sku} · {formatMoney(item.unitCostVnd, currency, rate)}/{item.unit}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {item.linkedOpenStackResource}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {ev.availableStock} / {item.maxCapacity} {item.unit}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        min {item.minThreshold} · {ev.utilizationPct}% used
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                      {ev.daysToDepletion !== null ? `${ev.daysToDepletion} ${t.daysLeft}` : '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      {ev.health === 'optimal' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.healthOptimal}
                        </span>
                      )}
                      {ev.health === 'low' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t.healthLow}
                        </span>
                      )}
                      {ev.health === 'critical' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t.healthCritical}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-6">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.id || ev.availableStock <= 0 || item.currentStock < 2}
                          onClick={() => handleConsume(item.id, 2)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <ArrowDownCircle className="w-3.5 h-3.5" />
                          {t.allocateBtn} (-2)
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleRestock(item.id, reorderQty)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                            ev.health === 'optimal'
                              ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          {t.smartRestock} (+{reorderQty})
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inventory Movement Log */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.movementsTitle}
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.movements.slice(0, 8).map((mov) => (
            <div key={mov.id} className="px-6 py-3 flex items-center justify-between gap-4 text-sm">
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {mov.sku} · {mov.itemName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {mov.reason} · {mov.operator} · {formatShortDate(mov.createdAt, locale)}
                </div>
              </div>
              <div
                className={`font-mono tabular-nums font-semibold shrink-0 ${
                  mov.delta >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {mov.delta >= 0 ? `+${mov.delta}` : mov.delta}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add SKU Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.addModalTitle}
            </h2>
            <form onSubmit={handleAddSku} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="HW-UPS-3KVA"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="hardware_node">{t.catHardware}</option>
                    <option value="compute_pool">{t.catCompute}</option>
                    <option value="storage_pool">{t.catStorage}</option>
                    <option value="network_pool">{t.catNetwork}</option>
                    <option value="license_sku">{t.catLicense}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Item Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Smart Rack UPS 3kVA"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Stock
                  </label>
                  <input
                    type="number"
                    value={currentStock}
                    onChange={(e) => setCurrentStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Min Alert
                  </label>
                  <input
                    type="number"
                    value={minThreshold}
                    onChange={(e) => setMinThreshold(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Max Cap
                  </label>
                  <input
                    type="number"
                    value={maxCapacity}
                    onChange={(e) => setMaxCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Unit
                  </label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Unit Cost (VND)
                  </label>
                  <input
                    type="number"
                    value={unitCostVnd}
                    onChange={(e) => setUnitCostVnd(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    OpenStack Ref
                  </label>
                  <input
                    type="text"
                    value={linkedResource}
                    onChange={(e) => setLinkedResource(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {translations[locale].openstack.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {translations[locale].common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
