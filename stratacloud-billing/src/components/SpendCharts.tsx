import { useState } from 'react';
import { formatMoney } from '../lib/format';
import type { Locale } from '../lib/i18n';
import type { SpendTimePoint } from '../lib/types';

interface SpendChartsProps {
  series: SpendTimePoint[];
  currency: 'VND' | 'USD';
  usdExchangeRate: number;
  locale: Locale;
  chartTitle: string;
  chartSubtitle: string;
  budgetLineLabel: string;
  breakdownTitle: string;
}

export function SpendCharts({
  series,
  currency,
  usdExchangeRate,
  locale,
  chartTitle,
  chartSubtitle,
  budgetLineLabel,
  breakdownTitle,
}: SpendChartsProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(series.length > 0 ? series.length - 1 : null);

  const maxTotal = Math.max(
    1,
    ...series.map((p) => Math.max(p.totalVnd, p.budgetTargetVnd))
  ) * 1.12;

  const totals = series.reduce(
    (acc, p) => {
      acc.compute += p.computeVnd;
      acc.storage += p.storageVnd;
      acc.network += p.networkVnd;
      acc.inventory += p.inventoryVnd;
      acc.all += p.totalVnd;
      return acc;
    },
    { compute: 0, storage: 0, network: 0, inventory: 0, all: 0 }
  );

  const activePoint = hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : series[series.length - 1];
  const budgetTargetY = activePoint ? 180 - (activePoint.budgetTargetVnd / maxTotal) * 150 : 60;

  const categories = [
    {
      key: 'compute',
      label: locale === 'vi' ? 'Nova Compute (VM)' : 'Nova Compute (VMs)',
      amount: totals.compute,
      colorClass: 'bg-blue-600 dark:bg-blue-500',
    },
    {
      key: 'storage',
      label: locale === 'vi' ? 'Cinder Block Storage' : 'Cinder Block Storage',
      amount: totals.storage,
      colorClass: 'bg-sky-500 dark:bg-sky-400',
    },
    {
      key: 'network',
      label: locale === 'vi' ? 'Neutron Floating IP' : 'Neutron Network & IP',
      amount: totals.network,
      colorClass: 'bg-slate-600 dark:bg-slate-400',
    },
    {
      key: 'inventory',
      label: locale === 'vi' ? 'Kho SKU & Bản quyền' : 'Smart Inventory & SKUs',
      amount: totals.inventory,
      colorClass: 'bg-amber-500 dark:bg-amber-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Main 14-day Stacked Bar + Budget Line Chart */}
      <div className="xl:col-span-8 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {chartTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {chartSubtitle}
            </p>
          </div>
          {activePoint && (
            <div className="text-left sm:text-right shrink-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {activePoint.label}
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(activePoint.totalVnd, currency, usdExchangeRate)}
              </div>
            </div>
          )}
        </div>

        {/* SVG Chart */}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 700 210"
            className="w-full h-56 select-none"
            role="img"
            aria-label={chartTitle}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = 180 - ratio * 150;
              return (
                <line
                  key={ratio}
                  x1="12"
                  x2="688"
                  y1={y}
                  y2={y}
                  className="stroke-slate-100 dark:stroke-slate-800/80"
                  strokeWidth="1"
                />
              );
            })}

            {/* Budget threshold line */}
            <line
              x1="12"
              x2="688"
              y1={budgetTargetY}
              y2={budgetTargetY}
              className="stroke-amber-500 dark:stroke-amber-400"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />

            {/* Stacked bars */}
            {series.map((point, idx) => {
              const step = 672 / Math.max(1, series.length);
              const barWidth = Math.min(28, step * 0.62);
              const x = 16 + idx * step + (step - barWidth) / 2;

              const hCompute = (point.computeVnd / maxTotal) * 150;
              const hStorage = (point.storageVnd / maxTotal) * 150;
              const hNetwork = (point.networkVnd / maxTotal) * 150;
              const hInventory = (point.inventoryVnd / maxTotal) * 150;

              const yCompute = 180 - hCompute;
              const yStorage = yCompute - hStorage;
              const yNetwork = yStorage - hNetwork;
              const yInventory = yNetwork - hInventory;

              const isActive = hoveredIdx === idx;

              return (
                <g
                  key={point.label}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x - 4}
                    y={24}
                    width={barWidth + 8}
                    height={162}
                    rx={4}
                    className={
                      isActive
                        ? 'fill-slate-100/80 dark:fill-slate-800/60'
                        : 'fill-transparent'
                    }
                  />
                  <rect
                    x={x}
                    y={yCompute}
                    width={barWidth}
                    height={Math.max(0, hCompute)}
                    rx={2}
                    className="fill-blue-600 dark:fill-blue-500 transition-opacity"
                  />
                  <rect
                    x={x}
                    y={yStorage}
                    width={barWidth}
                    height={Math.max(0, hStorage)}
                    className="fill-sky-400 dark:fill-sky-400"
                  />
                  <rect
                    x={x}
                    y={yNetwork}
                    width={barWidth}
                    height={Math.max(0, hNetwork)}
                    className="fill-slate-500 dark:fill-slate-400"
                  />
                  {hInventory > 0 && (
                    <rect
                      x={x}
                      y={yInventory}
                      width={barWidth}
                      height={Math.max(0, hInventory)}
                      rx={2}
                      className="fill-amber-500 dark:fill-amber-400"
                    />
                  )}
                  <text
                    x={x + barWidth / 2}
                    y={199}
                    textAnchor="middle"
                    className="text-[10px] fill-slate-500 dark:fill-slate-400 font-mono"
                  >
                    {idx % 2 === 0 || isActive ? point.label.replace('Nov ', '11/').replace('Dec ', '12/') : ''}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Legend & Hovered Day Breakdown */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 dark:bg-blue-500" />
              Compute
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" />
              Cinder
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 dark:bg-slate-400" />
              Neutron
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
              SKU
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
              <span className="w-3 border-t-2 border-dashed border-amber-500" />
              {budgetLineLabel}
            </span>
          </div>
          {activePoint && (
            <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Compute {formatMoney(activePoint.computeVnd, currency, usdExchangeRate)} · Cinder {formatMoney(activePoint.storageVnd, currency, usdExchangeRate)}
            </div>
          )}
        </div>
      </div>

      {/* Service Cost Allocation Breakdown */}
      <div className="xl:col-span-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {breakdownTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {locale === 'vi' ? 'Tổng hợp 14 ngày gần nhất' : '14-day cumulative distribution'}
          </p>

          {/* Proportional stacked bar */}
          <div className="mt-5 h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
            {categories.map((cat) => {
              const pct = totals.all > 0 ? (cat.amount / totals.all) * 100 : 0;
              return (
                <div
                  key={cat.key}
                  style={{ width: `${pct}%` }}
                  className={`${cat.colorClass} h-full`}
                  title={`${cat.label}: ${pct.toFixed(1)}%`}
                />
              );
            })}
          </div>

          <div className="mt-6 space-y-4">
            {categories.map((cat) => {
              const pct = totals.all > 0 ? (cat.amount / totals.all) * 100 : 0;
              return (
                <div key={cat.key} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${cat.colorClass}`} />
                    <span className="text-sm text-slate-700 dark:text-slate-200 truncate">
                      {cat.label}
                    </span>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {formatMoney(cat.amount, currency, usdExchangeRate)}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {pct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {locale === 'vi' ? 'Tổng chi tiêu chu kỳ' : 'Period Total'}
          </span>
          <span className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(totals.all, currency, usdExchangeRate)}
          </span>
        </div>
      </div>
    </div>
  );
}
