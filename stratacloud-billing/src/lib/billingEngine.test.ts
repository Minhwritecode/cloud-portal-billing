import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoiceFromLedger,
  calculateInstanceHourlyCharge,
  calculateScheduleMonthlySavings,
  evaluateBudgetGuardrail,
  evaluateInventoryHealth,
  executeIdempotentBillingCycle,
  formatCsvReport,
} from './billingEngine';
import type {
  BillingPolicy,
  BudgetGuardrailConfig,
  ComputeSchedule,
  InventoryItem,
  OpenStackFlavor,
  OpenStackInstance,
} from './types';

const samplePolicy: BillingPolicy = {
  shutoffRateRatio: 0.2,
  cinderGbHourlyVnd: 25,
  floatingIpHourlyVnd: 350,
  vatRate: 0.08,
  currency: 'VND',
  usdExchangeRate: 25400,
  autoInvoiceDay: 1,
  monthlyBudgetVnd: 45_000_000,
};

const sampleFlavors: OpenStackFlavor[] = [
  { id: 'flv-tiny', name: 'm1.tiny', vcpus: 1, ramMb: 512, diskGb: 1, hourlyRateVnd: 1200 },
  { id: 'flv-med', name: 'm1.medium', vcpus: 2, ramMb: 4096, diskGb: 40, hourlyRateVnd: 4800 },
];

const sampleInstances: OpenStackInstance[] = [
  {
    id: 'vm-active',
    name: 'erp-api-01',
    projectId: 'proj-sme',
    projectName: 'VietTech SME',
    environment: 'production',
    flavorId: 'flv-med',
    imageId: 'img-ubuntu',
    networkId: 'net-priv',
    status: 'ACTIVE',
    privateIp: '10.0.0.12',
    floatingIp: '203.113.10.21',
    attachedVolumeGb: 100,
    createdAt: '2026-12-01T00:00:00Z',
    uptimeHours: 48,
    hostNode: 'compute-01',
  },
  {
    id: 'vm-shutoff',
    name: 'staging-worker',
    projectId: 'proj-sme',
    projectName: 'VietTech SME',
    environment: 'staging',
    flavorId: 'flv-tiny',
    imageId: 'img-cirros',
    networkId: 'net-priv',
    status: 'SHUTOFF',
    privateIp: '10.0.0.15',
    attachedVolumeGb: 40,
    createdAt: '2026-12-02T00:00:00Z',
    uptimeHours: 20,
    hostNode: 'compute-01',
  },
  {
    id: 'vm-build',
    name: 'provisioning-node',
    projectId: 'proj-sme',
    projectName: 'VietTech SME',
    environment: 'dev',
    flavorId: 'flv-med',
    imageId: 'img-ubuntu',
    networkId: 'net-priv',
    status: 'BUILD',
    privateIp: '10.0.0.19',
    attachedVolumeGb: 50,
    createdAt: '2026-12-06T10:00:00Z',
    uptimeHours: 0,
    hostNode: 'compute-02',
  },
  {
    id: 'vm-error',
    name: 'failed-node',
    projectId: 'proj-sme',
    projectName: 'VietTech SME',
    environment: 'dev',
    flavorId: 'flv-med',
    imageId: 'img-ubuntu',
    networkId: 'net-priv',
    status: 'ERROR',
    privateIp: '10.0.0.22',
    attachedVolumeGb: 50,
    createdAt: '2026-12-06T10:00:00Z',
    uptimeHours: 0,
    hostNode: 'compute-02',
  },
];

test('ACTIVE VM bills 100% compute + storage + floating IP', () => {
  const charge = calculateInstanceHourlyCharge(sampleInstances[0], sampleFlavors[1], samplePolicy);
  assert.equal(charge.billable, true);
  assert.equal(charge.appliedRatio, 1);
  assert.equal(charge.computeVnd, 4800);
  assert.equal(charge.storageVnd, 2500);
  assert.equal(charge.networkVnd, 350);
  assert.equal(charge.totalVnd, 7650);
});

test('SHUTOFF VM bills agreed 20% standby compute + 100% storage', () => {
  const charge = calculateInstanceHourlyCharge(sampleInstances[1], sampleFlavors[0], samplePolicy);
  assert.equal(charge.billable, true);
  assert.equal(charge.appliedRatio, 0.2);
  assert.equal(charge.computeVnd, 240);
  assert.equal(charge.storageVnd, 1000);
  assert.equal(charge.networkVnd, 0);
  assert.equal(charge.totalVnd, 1240);
});

test('BUILD and ERROR VMs are strictly excluded from billing', () => {
  const buildCharge = calculateInstanceHourlyCharge(sampleInstances[2], sampleFlavors[1], samplePolicy);
  const errorCharge = calculateInstanceHourlyCharge(sampleInstances[3], sampleFlavors[1], samplePolicy);
  assert.equal(buildCharge.billable, false);
  assert.equal(buildCharge.totalVnd, 0);
  assert.equal(errorCharge.billable, false);
  assert.equal(errorCharge.totalVnd, 0);
});

test('Idempotent billing cycle prevents duplicate ledger transactions on re-run', () => {
  const firstRun = executeIdempotentBillingCycle({
    cycleWindow: '2026-12-06T14:00',
    instances: sampleInstances,
    flavors: sampleFlavors,
    existingLedger: [],
    policy: samplePolicy,
  });

  assert.equal(firstRun.newEntriesCount, 2);
  assert.equal(firstRun.excludedCount, 2);
  assert.equal(firstRun.skippedIdempotentCount, 0);
  assert.equal(firstRun.totalCycleBilledVnd, 7650 + 1240);

  const secondRun = executeIdempotentBillingCycle({
    cycleWindow: '2026-12-06T14:00',
    instances: sampleInstances,
    flavors: sampleFlavors,
    existingLedger: firstRun.newEntries,
    policy: samplePolicy,
  });

  assert.equal(secondRun.newEntriesCount, 0);
  assert.equal(secondRun.skippedIdempotentCount, 2);
  assert.equal(secondRun.totalCycleBilledVnd, 0);

  const nextWindowRun = executeIdempotentBillingCycle({
    cycleWindow: '2026-12-06T15:00',
    instances: sampleInstances,
    flavors: sampleFlavors,
    existingLedger: firstRun.newEntries,
    policy: samplePolicy,
  });

  assert.equal(nextWindowRun.newEntriesCount, 2);
  assert.equal(nextWindowRun.skippedIdempotentCount, 0);
});

test('Invoice builder aggregates OpenStack ledger and computes VAT accurately', () => {
  const cycle = executeIdempotentBillingCycle({
    cycleWindow: '2026-12-06T14:00',
    instances: sampleInstances,
    flavors: sampleFlavors,
    existingLedger: [],
    policy: samplePolicy,
  });

  const invoice = buildInvoiceFromLedger({
    id: 'inv-test',
    invoiceNumber: 'INV-2026-099',
    tenantName: 'VietTech SME Co., Ltd',
    taxCode: '0401999888',
    projectName: 'VietTech SME',
    periodLabel: '2026-12',
    ledgerEntries: cycle.newEntries,
    vatRate: 0.08,
  });

  assert.equal(invoice.subtotalVnd, 8890);
  assert.equal(invoice.vatAmountVnd, Math.round(8890 * 0.08));
  assert.equal(invoice.totalVnd, 8890 + Math.round(8890 * 0.08));
});

test('Smart inventory evaluation detects critical and low stock and computes reorder quantity', () => {
  const criticalItem: InventoryItem = {
    id: 'inv-1',
    sku: 'IP-FLOAT-V4',
    name: 'Floating IPv4 Block',
    category: 'network_pool',
    unit: 'IP',
    currentStock: 18,
    reservedStock: 14,
    minThreshold: 10,
    maxCapacity: 64,
    dailyBurnRate: 2,
    unitCostVnd: 120000,
    supplier: 'VNPT Peering Pool',
    linkedOpenStackResource: 'neutron:public',
    autoReorderEnabled: true,
    lastRestockedAt: '2026-11-28T09:00:00Z',
  };

  const evalCritical = evaluateInventoryHealth(criticalItem);
  assert.equal(evalCritical.availableStock, 4);
  assert.equal(evalCritical.health, 'critical');
  assert.equal(evalCritical.daysToDepletion, 2);
  assert.equal(evalCritical.recommendedReorderQty, 36);
});

test('CSV report formatter escapes commas, quotes, and formula injection cleanly', () => {
  const csv = formatCsvReport(
    ['Name', 'Amount', 'Formula'],
    [['VietTech, Ltd', -50000, '=CMD()']],
  );
  assert.equal(csv, 'Name,Amount,Formula\n"VietTech, Ltd",-50000,\'=CMD()');
});

test('Budget guardrail detects warning/breach and targets only dev/staging ACTIVE VMs', () => {
  const guardrailConfig: BudgetGuardrailConfig = {
    enabled: true,
    warningThresholdPct: 80,
    autoStopThresholdPct: 100,
    targetEnvironments: ['dev', 'staging'],
    notifyEmails: 'finops@sme.vn',
    lastEvaluatedAt: '2026-12-06T00:00:00Z',
    currentStatus: 'nominal',
  };

  const instancesWithActiveStaging: OpenStackInstance[] = [
    ...sampleInstances,
    {
      ...sampleInstances[0],
      id: 'vm-staging-active',
      name: 'staging-etl',
      environment: 'staging',
      status: 'ACTIVE',
    },
  ];

  const warnEval = evaluateBudgetGuardrail({
    currentSpendVnd: 37_000_000,
    monthlyBudgetVnd: 45_000_000,
    config: guardrailConfig,
    instances: instancesWithActiveStaging,
    flavors: sampleFlavors,
    policy: samplePolicy,
  });
  assert.equal(warnEval.status, 'warning');
  assert.equal(warnEval.eligibleInstances.length, 1);
  assert.equal(warnEval.eligibleInstances[0].id, 'vm-staging-active');
  assert.equal(warnEval.hourlySavingsVnd, 4800 - 960);

  const breachEval = evaluateBudgetGuardrail({
    currentSpendVnd: 46_000_000,
    monthlyBudgetVnd: 45_000_000,
    config: guardrailConfig,
    instances: instancesWithActiveStaging,
    flavors: sampleFlavors,
    policy: samplePolicy,
  });
  assert.equal(breachEval.status, 'breached');
});

test('Compute scheduler 07:30-20:00 Mon-Fri calculates accurate SME monthly savings', () => {
  const schedule: ComputeSchedule = {
    id: 'sched-1',
    name: 'Business Hours',
    enabled: true,
    startTime: '07:30',
    stopTime: '20:00',
    daysOfWeek: 'Mon–Fri',
    targetInstanceIds: ['vm-active'],
  };

  const est = calculateScheduleMonthlySavings({
    schedule,
    instances: sampleInstances,
    flavors: sampleFlavors,
    policy: samplePolicy,
  });

  assert.equal(est.activeHoursPerDay, 12.5);
  assert.equal(est.activeDaysPerMonth, 22);
  assert.ok(est.savingsPct > 45 && est.savingsPct < 55);
  assert.ok(est.monthlySavingsVnd > 0);
});
