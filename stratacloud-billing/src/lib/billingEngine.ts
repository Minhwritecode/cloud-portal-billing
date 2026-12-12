import type {
  BillingCycleSummary,
  BillingLedgerEntry,
  BillingPolicy,
  BudgetGuardrailConfig,
  ComputeSchedule,
  InventoryHealth,
  InventoryItem,
  Invoice,
  InvoiceLineItem,
  OpenStackFlavor,
  OpenStackInstance,
} from './types';

export interface InstanceChargeBreakdown {
  billable: boolean;
  appliedRatio: number;
  computeVnd: number;
  storageVnd: number;
  networkVnd: number;
  totalVnd: number;
  reason: 'active_full' | 'shutoff_standby' | 'excluded_status';
}

export function calculateInstanceHourlyCharge(
  instance: OpenStackInstance,
  flavor: OpenStackFlavor | undefined,
  policy: BillingPolicy
): InstanceChargeBreakdown {
  if (instance.status === 'BUILD' || instance.status === 'ERROR') {
    return {
      billable: false,
      appliedRatio: 0,
      computeVnd: 0,
      storageVnd: 0,
      networkVnd: 0,
      totalVnd: 0,
      reason: 'excluded_status',
    };
  }

  const baseComputeRate = flavor ? flavor.hourlyRateVnd : 0;
  const appliedRatio = instance.status === 'ACTIVE' ? 1 : policy.shutoffRateRatio;
  const computeVnd = Math.round(baseComputeRate * appliedRatio);
  const storageVnd = Math.round(instance.attachedVolumeGb * policy.cinderGbHourlyVnd);
  const networkVnd = instance.floatingIp ? policy.floatingIpHourlyVnd : 0;
  const totalVnd = computeVnd + storageVnd + networkVnd;

  return {
    billable: true,
    appliedRatio,
    computeVnd,
    storageVnd,
    networkVnd,
    totalVnd,
    reason: instance.status === 'ACTIVE' ? 'active_full' : 'shutoff_standby',
  };
}

export function executeIdempotentBillingCycle(params: {
  cycleWindow: string;
  instances: OpenStackInstance[];
  flavors: OpenStackFlavor[];
  existingLedger: BillingLedgerEntry[];
  policy: BillingPolicy;
  executedAt?: string;
}): BillingCycleSummary {
  const {
    cycleWindow,
    instances,
    flavors,
    existingLedger,
    policy,
    executedAt = new Date().toISOString(),
  } = params;

  const existingKeys = new Set(existingLedger.map((entry) => entry.idempotencyKey));
  const flavorMap = new Map(flavors.map((f) => [f.id, f]));

  const newEntries: BillingLedgerEntry[] = [];
  let skippedIdempotentCount = 0;
  let excludedCount = 0;
  let totalCycleBilledVnd = 0;

  for (const instance of instances) {
    const flavor = flavorMap.get(instance.flavorId);
    const charge = calculateInstanceHourlyCharge(instance, flavor, policy);

    if (!charge.billable) {
      excludedCount += 1;
      continue;
    }

    const idempotencyKey = `${cycleWindow}:${instance.id}`;
    if (existingKeys.has(idempotencyKey)) {
      skippedIdempotentCount += 1;
      continue;
    }

    const entry: BillingLedgerEntry = {
      id: `ldg-${cycleWindow.replace(/[^0-9]/g, '')}-${instance.id}`,
      idempotencyKey,
      cycleWindow,
      instanceId: instance.id,
      instanceName: instance.name,
      projectName: instance.projectName,
      flavorName: flavor?.name ?? instance.flavorId,
      vmStatus: instance.status,
      computeVnd: charge.computeVnd,
      storageVnd: charge.storageVnd,
      networkVnd: charge.networkVnd,
      totalVnd: charge.totalVnd,
      appliedRatio: charge.appliedRatio,
      createdAt: executedAt,
    };

    existingKeys.add(idempotencyKey);
    newEntries.push(entry);
    totalCycleBilledVnd += charge.totalVnd;
  }

  return {
    cycleWindow,
    executedAt,
    processedInstances: instances.length,
    newEntriesCount: newEntries.length,
    skippedIdempotentCount,
    excludedCount,
    totalCycleBilledVnd,
    newEntries,
  };
}

export function buildInvoiceFromLedger(params: {
  id: string;
  invoiceNumber: string;
  tenantName: string;
  taxCode: string;
  projectName: string;
  periodLabel: string;
  ledgerEntries: BillingLedgerEntry[];
  inventoryLineItems?: InvoiceLineItem[];
  vatRate: number;
  issuedAt?: string;
  dueDate?: string;
}): Invoice {
  const {
    id,
    invoiceNumber,
    tenantName,
    taxCode,
    projectName,
    periodLabel,
    ledgerEntries,
    inventoryLineItems = [],
    vatRate,
    issuedAt = new Date().toISOString(),
    dueDate = new Date(Date.now() + 14 * 86400 * 1000).toISOString(),
  } = params;

  let computeTotal = 0;
  let storageTotal = 0;
  let networkTotal = 0;

  for (const entry of ledgerEntries) {
    computeTotal += entry.computeVnd;
    storageTotal += entry.storageVnd;
    networkTotal += entry.networkVnd;
  }

  const items: InvoiceLineItem[] = [];
  if (computeTotal > 0) {
    items.push({
      id: `${id}-compute`,
      description: `OpenStack Nova Compute (${ledgerEntries.length} metered VM cycles)`,
      category: 'compute',
      quantity: ledgerEntries.length,
      unitLabel: 'VM-hr',
      unitPriceVnd: Math.round(computeTotal / Math.max(1, ledgerEntries.length)),
      amountVnd: computeTotal,
    });
  }
  if (storageTotal > 0) {
    items.push({
      id: `${id}-storage`,
      description: 'OpenStack Cinder Block Storage (NVMe Pool)',
      category: 'storage',
      quantity: 1,
      unitLabel: 'cycle-bundle',
      unitPriceVnd: storageTotal,
      amountVnd: storageTotal,
    });
  }
  if (networkTotal > 0) {
    items.push({
      id: `${id}-network`,
      description: 'OpenStack Neutron Floating IPv4 & Gateway Bandwidth',
      category: 'network',
      quantity: 1,
      unitLabel: 'cycle-bundle',
      unitPriceVnd: networkTotal,
      amountVnd: networkTotal,
    });
  }

  for (const invItem of inventoryLineItems) {
    items.push(invItem);
  }

  const subtotalVnd = items.reduce((sum, item) => sum + item.amountVnd, 0);
  const vatAmountVnd = Math.round(subtotalVnd * vatRate);
  const totalVnd = subtotalVnd + vatAmountVnd;

  return {
    id,
    invoiceNumber,
    tenantName,
    taxCode,
    projectName,
    periodLabel,
    issuedAt,
    dueDate,
    status: 'pending',
    subtotalVnd,
    vatRate,
    vatAmountVnd,
    totalVnd,
    items,
  };
}

export interface InventoryEvaluation {
  availableStock: number;
  utilizationPct: number;
  health: InventoryHealth;
  daysToDepletion: number | null;
  recommendedReorderQty: number;
  estimatedRestockCostVnd: number;
}

export function evaluateInventoryHealth(item: InventoryItem): InventoryEvaluation {
  const availableStock = Math.max(0, item.currentStock - item.reservedStock);
  const utilizationPct =
    item.maxCapacity > 0
      ? Math.min(100, Math.round(((item.maxCapacity - availableStock) / item.maxCapacity) * 100))
      : 0;

  let health: InventoryHealth = 'optimal';
  if (availableStock <= Math.floor(item.minThreshold * 0.5)) {
    health = 'critical';
  } else if (availableStock <= item.minThreshold) {
    health = 'low';
  }

  const daysToDepletion =
    item.dailyBurnRate > 0 ? Math.max(0, Math.round((availableStock / item.dailyBurnRate) * 10) / 10) : null;

  const targetStock = Math.round(item.maxCapacity * 0.85);
  const recommendedReorderQty =
    health === 'optimal' ? 0 : Math.max(item.minThreshold, targetStock - item.currentStock);
  const estimatedRestockCostVnd = recommendedReorderQty * item.unitCostVnd;

  return {
    availableStock,
    utilizationPct,
    health,
    daysToDepletion,
    recommendedReorderQty,
    estimatedRestockCostVnd,
  };
}

export function formatCsvReport(headers: string[], rows: Array<Array<string | number>>): string {
  const escapeCell = (value: string | number): string => {
    let str = String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }
  return lines.join('\n');
}

export interface GuardrailEvaluationResult {
  spendPct: number;
  status: 'nominal' | 'warning' | 'breached';
  eligibleInstances: OpenStackInstance[];
  hourlySavingsVnd: number;
}

export function evaluateBudgetGuardrail(params: {
  currentSpendVnd: number;
  monthlyBudgetVnd: number;
  config: BudgetGuardrailConfig;
  instances: OpenStackInstance[];
  flavors: OpenStackFlavor[];
  policy: BillingPolicy;
}): GuardrailEvaluationResult {
  const { currentSpendVnd, monthlyBudgetVnd, config, instances, flavors, policy } = params;
  const spendPct =
    monthlyBudgetVnd > 0
      ? Math.round((currentSpendVnd / monthlyBudgetVnd) * 1000) / 10
      : 0;

  let status: 'nominal' | 'warning' | 'breached' = 'nominal';
  if (spendPct >= config.autoStopThresholdPct) {
    status = 'breached';
  } else if (spendPct >= config.warningThresholdPct) {
    status = 'warning';
  }

  const flavorMap = new Map(flavors.map((f) => [f.id, f]));
  const eligibleInstances = instances.filter(
    (vm) => vm.status === 'ACTIVE' && config.targetEnvironments.includes(vm.environment)
  );

  const hourlySavingsVnd = eligibleInstances.reduce((sum, vm) => {
    const flavor = flavorMap.get(vm.flavorId);
    if (!flavor) return sum;
    const activeCompute = flavor.hourlyRateVnd;
    const shutoffCompute = Math.round(flavor.hourlyRateVnd * policy.shutoffRateRatio);
    return sum + Math.max(0, activeCompute - shutoffCompute);
  }, 0);

  return {
    spendPct,
    status,
    eligibleInstances,
    hourlySavingsVnd,
  };
}

export interface ScheduleSavingsEstimate {
  activeHoursPerDay: number;
  activeDaysPerMonth: number;
  baselineMonthlyComputeVnd: number;
  scheduledMonthlyComputeVnd: number;
  monthlySavingsVnd: number;
  savingsPct: number;
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function calculateScheduleMonthlySavings(params: {
  schedule: ComputeSchedule;
  instances: OpenStackInstance[];
  flavors: OpenStackFlavor[];
  policy: BillingPolicy;
}): ScheduleSavingsEstimate {
  const { schedule, instances, flavors, policy } = params;
  const startMin = parseMinutes(schedule.startTime);
  const stopMin = parseMinutes(schedule.stopTime);
  const rawMinutes = stopMin > startMin ? stopMin - startMin : 24 * 60 - startMin + stopMin;
  const activeHoursPerDay = Math.round((rawMinutes / 60) * 10) / 10;
  const activeDaysPerMonth = schedule.daysOfWeek === 'Mon–Fri' ? 22 : 30;
  const totalHoursMonth = 30 * 24; // 720h
  const activeHoursMonth = activeHoursPerDay * activeDaysPerMonth;
  const shutoffHoursMonth = Math.max(0, totalHoursMonth - activeHoursMonth);

  const flavorMap = new Map(flavors.map((f) => [f.id, f]));
  const targetVms = instances.filter((vm) => schedule.targetInstanceIds.includes(vm.id));

  let baselineMonthlyComputeVnd = 0;
  let scheduledMonthlyComputeVnd = 0;

  for (const vm of targetVms) {
    const flavor = flavorMap.get(vm.flavorId);
    if (!flavor) continue;
    baselineMonthlyComputeVnd += flavor.hourlyRateVnd * totalHoursMonth;
    scheduledMonthlyComputeVnd +=
      flavor.hourlyRateVnd * activeHoursMonth +
      Math.round(flavor.hourlyRateVnd * policy.shutoffRateRatio) * shutoffHoursMonth;
  }

  const monthlySavingsVnd = Math.max(0, Math.round(baselineMonthlyComputeVnd - scheduledMonthlyComputeVnd));
  const savingsPct =
    baselineMonthlyComputeVnd > 0
      ? Math.round((monthlySavingsVnd / baselineMonthlyComputeVnd) * 1000) / 10
      : 0;

  return {
    activeHoursPerDay,
    activeDaysPerMonth,
    baselineMonthlyComputeVnd,
    scheduledMonthlyComputeVnd,
    monthlySavingsVnd,
    savingsPct,
  };
}
