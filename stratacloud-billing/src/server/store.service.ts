import { Injectable } from '@nestjs/common';
import {
  buildInvoiceFromLedger,
  evaluateBudgetGuardrail,
  evaluateInventoryHealth,
  executeIdempotentBillingCycle,
  formatCsvReport,
} from '../lib/billingEngine';
import type {
  BillingLedgerEntry,
  BillingPolicy,
  BudgetGuardrailConfig,
  ComputeSchedule,
  DashboardSnapshot,
  GeneratedReport,
  GuardrailEvent,
  InventoryItem,
  InventoryMovement,
  Invoice,
  OpenStackConnectionConfig,
  OpenStackFlavor,
  OpenStackImage,
  OpenStackInstance,
  OpenStackNetwork,
  PaymentTransaction,
  ReportSchedule,
  SpendTimePoint,
} from '../lib/types';

@Injectable()
export class StoreService {
  private connection: OpenStackConnectionConfig = {
    mode: (process.env.OPENSTACK_MODE?.toLowerCase() === 'real' ? 'real' : 'mock'),
    cloudName: process.env.OPENSTACK_CLOUD || 'portal',
    authUrl: process.env.OPENSTACK_AUTH_URL || 'http://192.168.1.120/identity/v3',
    regionName: 'RegionOne',
    projectName: process.env.OPENSTACK_PROJECT || 'demo',
    username: 'demo',
    lastVerifiedAt: '2026-12-06T14:00:00Z',
    keystoneStatus: 'simulated',
    services: {
      keystone: 'UP',
      nova: 'UP',
      neutron: 'UP',
      glance: 'UP',
      cinder: 'UP',
    },
  };

  private policy: BillingPolicy = {
    shutoffRateRatio: 0.2,
    cinderGbHourlyVnd: 25,
    floatingIpHourlyVnd: 350,
    vatRate: 0.08,
    currency: 'VND',
    usdExchangeRate: 25400,
    autoInvoiceDay: 1,
    monthlyBudgetVnd: 48_000_000,
  };

  private walletBalanceVnd = 18_450_000;

  private readonly flavors: OpenStackFlavor[] = [
    { id: 'flv-tiny', name: 'm1.tiny', vcpus: 1, ramMb: 512, diskGb: 1, hourlyRateVnd: 1_200 },
    { id: 'flv-small', name: 'm1.small', vcpus: 1, ramMb: 2048, diskGb: 20, hourlyRateVnd: 2_600 },
    { id: 'flv-medium', name: 'm1.medium', vcpus: 2, ramMb: 4096, diskGb: 40, hourlyRateVnd: 5_200 },
    { id: 'flv-large', name: 'm1.large', vcpus: 4, ramMb: 8192, diskGb: 80, hourlyRateVnd: 10_400 },
    { id: 'flv-xlarge', name: 'c2.xlarge', vcpus: 8, ramMb: 16384, diskGb: 120, hourlyRateVnd: 19_800 },
  ];

  private readonly images: OpenStackImage[] = [
    {
      id: 'img-cirros',
      name: 'cirros-0.6.3-x86_64-disk',
      status: 'active',
      minDiskGb: 1,
      sizeMb: 21,
      osDistro: 'CirrOS 0.6.3',
    },
    {
      id: 'img-ubuntu',
      name: 'ubuntu-24.04-lts-cloudimg',
      status: 'active',
      minDiskGb: 10,
      sizeMb: 642,
      osDistro: 'Ubuntu 24.04 LTS',
    },
    {
      id: 'img-debian',
      name: 'debian-12-genericcloud',
      status: 'active',
      minDiskGb: 8,
      sizeMb: 418,
      osDistro: 'Debian 12 Bookworm',
    },
  ];

  private readonly networks: OpenStackNetwork[] = [
    { id: 'net-private', name: 'private', status: 'ACTIVE', cidr: '10.0.0.0/24', shared: false, external: false },
    { id: 'net-public', name: 'public', status: 'ACTIVE', cidr: '203.113.10.0/24', shared: false, external: true },
    { id: 'net-shared', name: 'shared', status: 'ACTIVE', cidr: '172.24.4.0/24', shared: true, external: false },
  ];

  private instances: OpenStackInstance[] = [
    {
      id: 'vm-erp-core',
      name: 'erp-core-prod-01',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'production',
      flavorId: 'flv-large',
      imageId: 'img-ubuntu',
      networkId: 'net-private',
      status: 'ACTIVE',
      privateIp: '10.0.0.14',
      floatingIp: '203.113.10.42',
      attachedVolumeGb: 250,
      createdAt: '2026-11-12T08:15:00Z',
      uptimeHours: 584,
      hostNode: 'compute-rack-01',
    },
    {
      id: 'vm-pos-sync',
      name: 'pos-inventory-gateway',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'production',
      flavorId: 'flv-medium',
      imageId: 'img-ubuntu',
      networkId: 'net-private',
      status: 'ACTIVE',
      privateIp: '10.0.0.21',
      floatingIp: '203.113.10.58',
      attachedVolumeGb: 120,
      createdAt: '2026-11-18T11:30:00Z',
      uptimeHours: 438,
      hostNode: 'compute-rack-01',
    },
    {
      id: 'vm-bi-etl',
      name: 'finops-etl-worker',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'staging',
      flavorId: 'flv-xlarge',
      imageId: 'img-debian',
      networkId: 'net-shared',
      status: 'ACTIVE',
      privateIp: '172.24.4.18',
      attachedVolumeGb: 500,
      createdAt: '2026-11-24T04:10:00Z',
      uptimeHours: 292,
      hostNode: 'compute-rack-02',
    },
    {
      id: 'vm-staging-qa',
      name: 'staging-qa-sandbox',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'staging',
      flavorId: 'flv-medium',
      imageId: 'img-ubuntu',
      networkId: 'net-private',
      status: 'SHUTOFF',
      privateIp: '10.0.0.35',
      attachedVolumeGb: 80,
      createdAt: '2026-11-29T14:20:00Z',
      uptimeHours: 96,
      hostNode: 'compute-rack-02',
    },
    {
      id: 'vm-cirros-probe',
      name: 'cirros-health-probe',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'dev',
      flavorId: 'flv-tiny',
      imageId: 'img-cirros',
      networkId: 'net-private',
      status: 'SHUTOFF',
      privateIp: '10.0.0.41',
      attachedVolumeGb: 10,
      createdAt: '2026-12-03T09:00:00Z',
      uptimeHours: 31,
      hostNode: 'compute-rack-01',
    },
    {
      id: 'vm-legacy-node',
      name: 'legacy-import-temp',
      projectId: 'proj-sme-01',
      projectName: 'AnPhat Commerce SME',
      environment: 'dev',
      flavorId: 'flv-small',
      imageId: 'img-debian',
      networkId: 'net-private',
      status: 'ERROR',
      privateIp: '10.0.0.88',
      attachedVolumeGb: 40,
      createdAt: '2026-12-05T16:40:00Z',
      uptimeHours: 0,
      hostNode: 'compute-rack-02',
    },
  ];

  private ledger: BillingLedgerEntry[] = [];

  private invoices: Invoice[] = [
    {
      id: 'inv-2026-10',
      invoiceNumber: 'INV-2026-1008',
      tenantName: 'AnPhat Commerce Co., Ltd',
      taxCode: '0401827491',
      projectName: 'AnPhat Commerce SME',
      periodLabel: '2026-10',
      issuedAt: '2026-11-01T02:00:00Z',
      dueDate: '2026-11-15T02:00:00Z',
      paidAt: '2026-11-04T07:42:00Z',
      paymentMethod: 'vnpay',
      status: 'paid',
      subtotalVnd: 34_200_000,
      vatRate: 0.08,
      vatAmountVnd: 2_736_000,
      totalVnd: 36_936_000,
      items: [
        {
          id: 'li-10-1',
          description: 'OpenStack Nova Compute Cluster (2,160 vCPU-hr)',
          category: 'compute',
          quantity: 2160,
          unitLabel: 'vCPU-hr',
          unitPriceVnd: 10_500,
          amountVnd: 22_680_000,
        },
        {
          id: 'li-10-2',
          description: 'OpenStack Cinder NVMe Storage (900 GB/mo)',
          category: 'storage',
          quantity: 900,
          unitLabel: 'GB',
          unitPriceVnd: 7_800,
          amountVnd: 7_020_000,
        },
        {
          id: 'li-10-3',
          description: 'POS Sync & SSL Commercial License Bundle (15 seats)',
          category: 'inventory_sku',
          quantity: 15,
          unitLabel: 'seat',
          unitPriceVnd: 300_000,
          amountVnd: 4_500_000,
        },
      ],
    },
    {
      id: 'inv-2026-11',
      invoiceNumber: 'INV-2026-1112',
      tenantName: 'AnPhat Commerce Co., Ltd',
      taxCode: '0401827491',
      projectName: 'AnPhat Commerce SME',
      periodLabel: '2026-11',
      issuedAt: '2026-12-01T02:00:00Z',
      dueDate: '2026-12-15T02:00:00Z',
      status: 'pending',
      subtotalVnd: 38_650_000,
      vatRate: 0.08,
      vatAmountVnd: 3_092_000,
      totalVnd: 41_742_000,
      items: [
        {
          id: 'li-11-1',
          description: 'OpenStack Nova Active Compute (2,420 vCPU-hr)',
          category: 'compute',
          quantity: 2420,
          unitLabel: 'vCPU-hr',
          unitPriceVnd: 10_600,
          amountVnd: 25_652_000,
        },
        {
          id: 'li-11-2',
          description: 'OpenStack Cinder Storage + Snapshot Pool (950 GB)',
          category: 'storage',
          quantity: 950,
          unitLabel: 'GB',
          unitPriceVnd: 8_200,
          amountVnd: 7_790_000,
        },
        {
          id: 'li-11-3',
          description: 'Neutron Floating IPv4 & Dedicated Gateway Bandwidth',
          category: 'network',
          quantity: 4,
          unitLabel: 'IP/mo',
          unitPriceVnd: 1_302_000,
          amountVnd: 5_208_000,
        },
      ],
    },
    {
      id: 'inv-2026-11b',
      invoiceNumber: 'INV-2026-1119',
      tenantName: 'AnPhat Logistics Branch',
      taxCode: '0401827491-002',
      projectName: 'Warehouse Edge Cluster',
      periodLabel: '2026-11',
      issuedAt: '2026-11-10T02:00:00Z',
      dueDate: '2026-11-25T02:00:00Z',
      status: 'overdue',
      subtotalVnd: 12_400_000,
      vatRate: 0.08,
      vatAmountVnd: 992_000,
      totalVnd: 13_392_000,
      items: [
        {
          id: 'li-11b-1',
          description: 'Edge Barcode & Warehouse Gateway Hardware Lease',
          category: 'inventory_sku',
          quantity: 4,
          unitLabel: 'unit',
          unitPriceVnd: 2_100_000,
          amountVnd: 8_400_000,
        },
        {
          id: 'li-11b-2',
          description: 'OpenStack Neutron VPN Peering & Backup Volume',
          category: 'network',
          quantity: 1,
          unitLabel: 'bundle',
          unitPriceVnd: 4_000_000,
          amountVnd: 4_000_000,
        },
      ],
    },
  ];

  private payments: PaymentTransaction[] = [
    {
      id: 'pay-901',
      transactionRef: 'VNPAY-261104-88219',
      invoiceId: 'inv-2026-10',
      invoiceNumber: 'INV-2026-1008',
      provider: 'vnpay',
      amountVnd: 36_936_000,
      status: 'succeeded',
      createdAt: '2026-11-04T07:42:00Z',
      settlementTimeMs: 1240,
      payerAccount: 'Vietcombank ···· 4821',
    },
    {
      id: 'pay-902',
      transactionRef: 'STRIPE-261128-33104',
      invoiceId: 'wallet-topup',
      invoiceNumber: 'CREDIT-TOPUP-08',
      provider: 'stripe',
      amountVnd: 15_000_000,
      status: 'succeeded',
      createdAt: '2026-11-28T15:19:00Z',
      settlementTimeMs: 980,
      payerAccount: 'Visa Corporate ···· 9014',
    },
  ];

  private inventory: InventoryItem[] = [
    {
      id: 'sku-vcpu-pool',
      sku: 'OS-NOVA-VCPU',
      name: 'OpenStack Nova vCPU Quota Pool',
      category: 'compute_pool',
      unit: 'vCPU',
      currentStock: 64,
      reservedStock: 16,
      minThreshold: 12,
      maxCapacity: 96,
      dailyBurnRate: 2.5,
      unitCostVnd: 420_000,
      supplier: 'DC-Danang Compute Cluster',
      linkedOpenStackResource: 'nova:compute-rack-01..02',
      autoReorderEnabled: true,
      lastRestockedAt: '2026-11-20T09:00:00Z',
    },
    {
      id: 'sku-cinder-nvme',
      sku: 'OS-CINDER-NVME',
      name: 'Cinder NVMe Block Storage Pool',
      category: 'storage_pool',
      unit: 'TB',
      currentStock: 12,
      reservedStock: 9,
      minThreshold: 4,
      maxCapacity: 24,
      dailyBurnRate: 0.4,
      unitCostVnd: 1_850_000,
      supplier: 'Ceph NVMe Array',
      linkedOpenStackResource: 'cinder:nvme-tier1',
      autoReorderEnabled: true,
      lastRestockedAt: '2026-11-15T10:30:00Z',
    },
    {
      id: 'sku-float-ip',
      sku: 'OS-NEUTRON-FIP',
      name: 'Neutron Public Floating IPv4 Pool',
      category: 'network_pool',
      unit: 'IP',
      currentStock: 16,
      reservedStock: 14,
      minThreshold: 6,
      maxCapacity: 32,
      dailyBurnRate: 0.5,
      unitCostVnd: 120_000,
      supplier: 'VNPT Peering ASN45899',
      linkedOpenStackResource: 'neutron:public',
      autoReorderEnabled: true,
      lastRestockedAt: '2026-11-05T08:00:00Z',
    },
    {
      id: 'sku-pos-terminal',
      sku: 'HW-POS-EDGE-X2',
      name: 'Smart Warehouse Handheld Scanner X2',
      category: 'hardware_node',
      unit: 'unit',
      currentStock: 9,
      reservedStock: 6,
      minThreshold: 5,
      maxCapacity: 40,
      dailyBurnRate: 1.2,
      unitCostVnd: 3_450_000,
      supplier: 'Advantech VN',
      linkedOpenStackResource: 'nova:pos-inventory-gateway',
      autoReorderEnabled: true,
      lastRestockedAt: '2026-11-22T14:00:00Z',
    },
    {
      id: 'sku-erp-seat',
      sku: 'LIC-ERP-SME-PRO',
      name: 'SME Commercial ERP & E-Invoice Seat',
      category: 'license_sku',
      unit: 'seat',
      currentStock: 50,
      reservedStock: 24,
      minThreshold: 10,
      maxCapacity: 100,
      dailyBurnRate: 1.0,
      unitCostVnd: 280_000,
      supplier: 'Internal SaaS Registry',
      linkedOpenStackResource: 'nova:erp-core-prod-01',
      autoReorderEnabled: false,
      lastRestockedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'sku-rfid-tag',
      sku: 'HW-RFID-UHF-500',
      name: 'Warehouse Smart Shelf RFID Tag Pack',
      category: 'hardware_node',
      unit: 'pack',
      currentStock: 14,
      reservedStock: 11,
      minThreshold: 8,
      maxCapacity: 60,
      dailyBurnRate: 1.5,
      unitCostVnd: 690_000,
      supplier: 'Zebra Technologies APAC',
      linkedOpenStackResource: 'neutron:shared',
      autoReorderEnabled: true,
      lastRestockedAt: '2026-11-18T11:20:00Z',
    },
  ];

  private movements: InventoryMovement[] = [
    {
      id: 'mov-101',
      itemId: 'sku-cinder-nvme',
      sku: 'OS-CINDER-NVME',
      itemName: 'Cinder NVMe Block Storage Pool',
      type: 'allocation',
      delta: -2,
      reason: 'Attached 500 GB + snapshot reserve to finops-etl-worker',
      operator: 'admin@anphat-sme.vn',
      createdAt: '2026-12-05T11:20:00Z',
    },
    {
      id: 'mov-102',
      itemId: 'sku-pos-terminal',
      sku: 'HW-POS-EDGE-X2',
      itemName: 'Smart Warehouse Handheld Scanner X2',
      type: 'allocation',
      delta: -4,
      reason: 'Dispatched to Da Nang Hub Zone B',
      operator: 'ops@anphat-sme.vn',
      createdAt: '2026-12-04T09:10:00Z',
    },
    {
      id: 'mov-103',
      itemId: 'sku-vcpu-pool',
      sku: 'OS-NOVA-VCPU',
      itemName: 'OpenStack Nova vCPU Quota Pool',
      type: 'restock',
      delta: 16,
      reason: 'Added compute-rack-02 hypervisor node allocation',
      operator: 'infra@anphat-sme.vn',
      createdAt: '2026-11-29T16:45:00Z',
    },
  ];

  private reportSchedules: ReportSchedule[] = [
    {
      id: 'rep-sched-daily',
      name: 'Daily OpenStack Burn & Anomaly Digest',
      type: 'daily_burn',
      frequency: 'daily',
      format: 'csv',
      recipients: 'cfo@anphat-sme.vn, finops@anphat-sme.vn',
      enabled: true,
      nextRunAt: '2026-12-07T00:00:00Z',
      lastRunAt: '2026-12-06T00:00:00Z',
    },
    {
      id: 'rep-sched-weekly',
      name: 'Weekly SME FinOps & Department Allocation',
      type: 'weekly_finops',
      frequency: 'weekly',
      format: 'csv',
      recipients: 'board@anphat-sme.vn',
      enabled: true,
      nextRunAt: '2026-12-08T01:00:00Z',
      lastRunAt: '2026-12-01T01:00:00Z',
    },
    {
      id: 'rep-sched-monthly',
      name: 'Monthly VAT E-Invoice & Revenue Ledger',
      type: 'monthly_vat',
      frequency: 'monthly',
      format: 'csv',
      recipients: 'accounting@anphat-sme.vn',
      enabled: true,
      nextRunAt: '2027-01-01T02:00:00Z',
      lastRunAt: '2026-12-01T02:00:00Z',
    },
    {
      id: 'rep-sched-inv',
      name: 'Smart Inventory Reorder & Capacity Alert',
      type: 'inventory_alert',
      frequency: 'daily',
      format: 'csv',
      recipients: 'warehouse@anphat-sme.vn, ops@anphat-sme.vn',
      enabled: true,
      nextRunAt: '2026-12-07T06:00:00Z',
      lastRunAt: '2026-12-06T06:00:00Z',
    },
  ];

  private generatedReports: GeneratedReport[] = [];

  private spendSeries: SpendTimePoint[] = [
    { label: 'Nov 23', computeVnd: 980_000, storageVnd: 310_000, networkVnd: 120_000, inventoryVnd: 240_000, totalVnd: 1_650_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 24', computeVnd: 1_040_000, storageVnd: 315_000, networkVnd: 125_000, inventoryVnd: 180_000, totalVnd: 1_660_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 25', computeVnd: 1_120_000, storageVnd: 330_000, networkVnd: 130_000, inventoryVnd: 0, totalVnd: 1_580_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 26', computeVnd: 1_090_000, storageVnd: 340_000, networkVnd: 130_000, inventoryVnd: 320_000, totalVnd: 1_880_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 27', computeVnd: 950_000, storageVnd: 340_000, networkVnd: 118_000, inventoryVnd: 0, totalVnd: 1_408_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 28', computeVnd: 910_000, storageVnd: 345_000, networkVnd: 115_000, inventoryVnd: 150_000, totalVnd: 1_520_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 29', computeVnd: 1_080_000, storageVnd: 360_000, networkVnd: 132_000, inventoryVnd: 210_000, totalVnd: 1_782_000, budgetTargetVnd: 1_600_000 },
    { label: 'Nov 30', computeVnd: 1_150_000, storageVnd: 365_000, networkVnd: 135_000, inventoryVnd: 0, totalVnd: 1_650_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 01', computeVnd: 1_210_000, storageVnd: 380_000, networkVnd: 140_000, inventoryVnd: 290_000, totalVnd: 2_020_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 02', computeVnd: 1_175_000, storageVnd: 380_000, networkVnd: 140_000, inventoryVnd: 0, totalVnd: 1_695_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 03', computeVnd: 1_090_000, storageVnd: 385_000, networkVnd: 138_000, inventoryVnd: 140_000, totalVnd: 1_753_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 04', computeVnd: 1_140_000, storageVnd: 390_000, networkVnd: 140_000, inventoryVnd: 260_000, totalVnd: 1_930_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 05', computeVnd: 1_195_000, storageVnd: 395_000, networkVnd: 142_000, inventoryVnd: 0, totalVnd: 1_732_000, budgetTargetVnd: 1_600_000 },
    { label: 'Dec 06', computeVnd: 1_160_000, storageVnd: 400_000, networkVnd: 142_000, inventoryVnd: 190_000, totalVnd: 1_892_000, budgetTargetVnd: 1_600_000 },
  ];

  private budgetGuardrail: BudgetGuardrailConfig = {
    enabled: true,
    warningThresholdPct: 80,
    autoStopThresholdPct: 100,
    targetEnvironments: ['dev', 'staging'],
    notifyEmails: 'cfo@anphat-sme.vn, devops@anphat-sme.vn',
    lastEvaluatedAt: '2026-12-06T13:05:00Z',
    currentStatus: 'nominal',
  };

  private guardrailEvents: GuardrailEvent[] = [
    {
      id: 'gr-101',
      timestamp: '2026-12-05T19:00:00Z',
      spendPct: 82.4,
      thresholdPct: 80,
      actionTaken: 'warning_alert',
      stoppedInstanceNames: [],
      hourlySavingsVnd: 0,
      message: 'Budget warning alert dispatched to cfo@anphat-sme.vn (exceeded 80% threshold prior to monthly budget revision).',
    },
  ];

  private computeSchedules: ComputeSchedule[] = [
    {
      id: 'csched-erp-biz',
      name: 'Giờ hành chính ERP / POS (Business Hours)',
      enabled: true,
      startTime: '07:30',
      stopTime: '20:00',
      daysOfWeek: 'Mon–Fri',
      targetInstanceIds: ['vm-erp-core', 'vm-pos-sync'],
      lastAction: 'start',
      lastExecutedAt: '2026-12-06T07:30:00Z',
    },
    {
      id: 'csched-staging-dev',
      name: 'Môi trường Staging & ETL (Dev/QA Window)',
      enabled: true,
      startTime: '08:30',
      stopTime: '18:00',
      daysOfWeek: 'Mon–Fri',
      targetInstanceIds: ['vm-bi-etl', 'vm-staging-qa', 'vm-cirros-probe'],
      lastAction: 'stop',
      lastExecutedAt: '2026-12-05T18:00:00Z',
    },
  ];

  constructor() {
    // Seed 2 initial idempotent hourly billing cycles so the ledger is populated on boot
    const windows = ['2026-12-06T12:00', '2026-12-06T13:00'];
    for (const w of windows) {
      const res = executeIdempotentBillingCycle({
        cycleWindow: w,
        instances: this.instances,
        flavors: this.flavors,
        existingLedger: this.ledger,
        policy: this.policy,
        executedAt: `${w}:05Z`,
      });
      this.ledger = [...res.newEntries, ...this.ledger];
    }

    // Seed 2 initial generated automated reports
    this.runScheduledReport('rep-sched-daily');
    this.runScheduledReport('rep-sched-inv');
  }

  getSnapshot(): DashboardSnapshot {
    return {
      connection: { ...this.connection, services: { ...this.connection.services } },
      policy: { ...this.policy },
      walletBalanceVnd: this.walletBalanceVnd,
      flavors: this.flavors,
      images: this.images,
      networks: this.networks,
      instances: this.instances.map((i) => ({ ...i })),
      ledger: this.ledger.slice(0, 80),
      invoices: this.invoices.map((inv) => ({ ...inv, items: [...inv.items] })),
      payments: [...this.payments],
      inventory: this.inventory.map((item) => ({ ...item })),
      movements: [...this.movements],
      reportSchedules: [...this.reportSchedules],
      generatedReports: [...this.generatedReports],
      spendSeries: [...this.spendSeries],
      budgetGuardrail: { ...this.budgetGuardrail, targetEnvironments: [...this.budgetGuardrail.targetEnvironments] },
      guardrailEvents: [...this.guardrailEvents],
      computeSchedules: this.computeSchedules.map((s) => ({ ...s, targetInstanceIds: [...s.targetInstanceIds] })),
    };
  }

  getConnection() {
    return this.connection;
  }

  updateConnection(next: Partial<OpenStackConnectionConfig>) {
    this.connection = {
      ...this.connection,
      ...next,
      services: { ...this.connection.services, ...(next.services ?? {}) },
      lastVerifiedAt: new Date().toISOString(),
    };
    return this.connection;
  }

  getFlavors() {
    return this.flavors;
  }

  getImages() {
    return this.images;
  }

  getNetworks() {
    return this.networks;
  }

  getInstances() {
    return this.instances;
  }

  addInstance(instance: OpenStackInstance) {
    this.instances = [instance, ...this.instances];
    // Deduct vCPU & floating IP from smart inventory
    const flavor = this.flavors.find((f) => f.id === instance.flavorId);
    if (flavor) {
      this.adjustInventoryStock('sku-vcpu-pool', -flavor.vcpus, 'allocation', `Provisioned VM ${instance.name}`);
    }
    if (instance.floatingIp) {
      this.adjustInventoryStock('sku-float-ip', -1, 'allocation', `Assigned Floating IP to ${instance.name}`);
    }
    return instance;
  }

  updateInstanceStatus(id: string, status: OpenStackInstance['status']) {
    const idx = this.instances.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    this.instances[idx] = { ...this.instances[idx], status };
    return this.instances[idx];
  }

  deleteInstance(id: string) {
    const existing = this.instances.find((i) => i.id === id);
    if (!existing) return null;
    this.instances = this.instances.filter((i) => i.id !== id);
    const flavor = this.flavors.find((f) => f.id === existing.flavorId);
    if (flavor) {
      this.adjustInventoryStock('sku-vcpu-pool', flavor.vcpus, 'release', `Released vCPU from deleted VM ${existing.name}`);
    }
    if (existing.floatingIp) {
      this.adjustInventoryStock('sku-float-ip', 1, 'release', `Released Floating IP from ${existing.name}`);
    }
    return existing;
  }

  runBillingCycle(cycleWindow: string) {
    const summary = executeIdempotentBillingCycle({
      cycleWindow,
      instances: this.instances,
      flavors: this.flavors,
      existingLedger: this.ledger,
      policy: this.policy,
    });

    if (summary.newEntries.length > 0) {
      this.ledger = [...summary.newEntries, ...this.ledger];
      const latestPoint = this.spendSeries[this.spendSeries.length - 1];
      if (latestPoint) {
        const addedCompute = summary.newEntries.reduce((s, e) => s + e.computeVnd, 0);
        const addedStorage = summary.newEntries.reduce((s, e) => s + e.storageVnd, 0);
        const addedNetwork = summary.newEntries.reduce((s, e) => s + e.networkVnd, 0);
        const updated = {
          ...latestPoint,
          computeVnd: latestPoint.computeVnd + addedCompute,
          storageVnd: latestPoint.storageVnd + addedStorage,
          networkVnd: latestPoint.networkVnd + addedNetwork,
          totalVnd: latestPoint.totalVnd + summary.totalCycleBilledVnd,
        };
        this.spendSeries = [...this.spendSeries.slice(0, -1), updated];
      }
      if (this.budgetGuardrail.enabled) {
        this.evaluateAndEnforceGuardrail(false);
      }
    }
    return summary;
  }

  updatePolicy(patch: Partial<BillingPolicy>) {
    this.policy = { ...this.policy, ...patch };
    return this.policy;
  }

  updateGuardrailConfig(patch: Partial<BudgetGuardrailConfig>) {
    this.budgetGuardrail = {
      ...this.budgetGuardrail,
      ...patch,
      targetEnvironments: patch.targetEnvironments
        ? [...patch.targetEnvironments]
        : this.budgetGuardrail.targetEnvironments,
    };
    return this.budgetGuardrail;
  }

  evaluateAndEnforceGuardrail(forceBreachTest = false) {
    const currentSpendVnd = this.spendSeries.reduce((s, p) => s + p.totalVnd, 0);
    const effectiveSpend = forceBreachTest
      ? Math.round(this.policy.monthlyBudgetVnd * (this.budgetGuardrail.autoStopThresholdPct / 100) + 150_000)
      : currentSpendVnd;

    const evaluation = evaluateBudgetGuardrail({
      currentSpendVnd: effectiveSpend,
      monthlyBudgetVnd: this.policy.monthlyBudgetVnd,
      config: this.budgetGuardrail,
      instances: this.instances,
      flavors: this.flavors,
      policy: this.policy,
    });

    const now = new Date().toISOString();
    this.budgetGuardrail = {
      ...this.budgetGuardrail,
      lastEvaluatedAt: now,
      currentStatus: evaluation.status,
    };

    const stoppedNames: string[] = [];
    if ((evaluation.status === 'breached' || forceBreachTest) && this.budgetGuardrail.enabled) {
      for (const targetVm of evaluation.eligibleInstances) {
        this.updateInstanceStatus(targetVm.id, 'SHUTOFF');
        stoppedNames.push(targetVm.name);
      }
      const event: GuardrailEvent = {
        id: `gr-${Date.now()}`,
        timestamp: now,
        spendPct: evaluation.spendPct,
        thresholdPct: this.budgetGuardrail.autoStopThresholdPct,
        actionTaken: forceBreachTest ? 'manual_enforce' : 'auto_shutoff',
        stoppedInstanceNames: stoppedNames,
        hourlySavingsVnd: evaluation.hourlySavingsVnd,
        message:
          stoppedNames.length > 0
            ? `Auto-SHUTOFF applied to ${stoppedNames.join(', ')} (${evaluation.spendPct}% of monthly budget; saves ${evaluation.hourlySavingsVnd.toLocaleString('en-US')} VND/hr).`
            : `Budget threshold (${evaluation.spendPct}%) reached; all target dev/staging VMs are already SHUTOFF.`,
      };
      this.guardrailEvents = [event, ...this.guardrailEvents].slice(0, 20);
      return { config: this.budgetGuardrail, evaluation, event };
    }

    if (evaluation.status === 'warning') {
      const event: GuardrailEvent = {
        id: `gr-${Date.now()}`,
        timestamp: now,
        spendPct: evaluation.spendPct,
        thresholdPct: this.budgetGuardrail.warningThresholdPct,
        actionTaken: 'warning_alert',
        stoppedInstanceNames: [],
        hourlySavingsVnd: evaluation.hourlySavingsVnd,
        message: `Spend reached ${evaluation.spendPct}% of monthly budget. Warning sent to ${this.budgetGuardrail.notifyEmails}.`,
      };
      this.guardrailEvents = [event, ...this.guardrailEvents].slice(0, 20);
      return { config: this.budgetGuardrail, evaluation, event };
    }

    return { config: this.budgetGuardrail, evaluation, event: null };
  }

  addComputeSchedule(input: Omit<ComputeSchedule, 'id'>) {
    const created: ComputeSchedule = {
      ...input,
      id: `csched-${Date.now()}`,
    };
    this.computeSchedules = [created, ...this.computeSchedules];
    return created;
  }

  toggleComputeSchedule(id: string, enabled: boolean) {
    const idx = this.computeSchedules.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.computeSchedules[idx] = { ...this.computeSchedules[idx], enabled };
    return this.computeSchedules[idx];
  }

  executeComputeSchedule(id: string, action: 'start' | 'stop') {
    const idx = this.computeSchedules.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    const schedule = this.computeSchedules[idx];
    const targetStatus = action === 'start' ? 'ACTIVE' : 'SHUTOFF';
    const updatedNames: string[] = [];

    for (const vmId of schedule.targetInstanceIds) {
      const vm = this.instances.find((i) => i.id === vmId);
      if (vm && vm.status !== 'ERROR' && vm.status !== 'BUILD') {
        this.updateInstanceStatus(vmId, targetStatus);
        updatedNames.push(vm.name);
      }
    }

    const now = new Date().toISOString();
    this.computeSchedules[idx] = {
      ...schedule,
      lastAction: action,
      lastExecutedAt: now,
    };

    return {
      schedule: this.computeSchedules[idx],
      action,
      updatedInstances: updatedNames,
    };
  }

  generateInvoice(tenantName: string, taxCode: string, periodLabel: string) {
    const invoiceNum = `INV-2026-${1200 + this.invoices.length + 1}`;
    const id = `inv-${Date.now()}`;
    const slice = this.ledger.slice(0, 12);
    const invoice = buildInvoiceFromLedger({
      id,
      invoiceNumber: invoiceNum,
      tenantName,
      taxCode,
      projectName: this.connection.projectName,
      periodLabel,
      ledgerEntries: slice,
      vatRate: this.policy.vatRate,
    });
    this.invoices = [invoice, ...this.invoices];
    return invoice;
  }

  payInvoice(
    invoiceId: string,
    provider: PaymentTransaction['provider'],
    payerAccount: string
  ) {
    const idx = this.invoices.findIndex((inv) => inv.id === invoiceId);
    if (idx === -1) return null;
    const inv = this.invoices[idx];
    if (inv.status === 'paid') {
      return { invoice: inv, transaction: null, alreadyPaid: true };
    }
    if (provider === 'credit_balance') {
      if (this.walletBalanceVnd < inv.totalVnd) {
        return { error: 'INSUFFICIENT_BALANCE' as const };
      }
      this.walletBalanceVnd -= inv.totalVnd;
    }
    const now = new Date().toISOString();
    const updatedInvoice: Invoice = {
      ...inv,
      status: 'paid',
      paidAt: now,
      paymentMethod: provider,
    };
    this.invoices[idx] = updatedInvoice;

    const tx: PaymentTransaction = {
      id: `pay-${Date.now()}`,
      transactionRef: `${provider.toUpperCase()}-${Date.now().toString().slice(-6)}`,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      provider,
      amountVnd: inv.totalVnd,
      status: 'succeeded',
      createdAt: now,
      settlementTimeMs: provider === 'vietqr' ? 1850 : 840,
      payerAccount,
    };
    this.payments = [tx, ...this.payments];
    return { invoice: updatedInvoice, transaction: tx, alreadyPaid: false };
  }

  topUpWallet(amountVnd: number, provider: PaymentTransaction['provider'], payerAccount: string) {
    this.walletBalanceVnd += amountVnd;
    const tx: PaymentTransaction = {
      id: `pay-${Date.now()}`,
      transactionRef: `${provider.toUpperCase()}-TOPUP-${Date.now().toString().slice(-5)}`,
      invoiceId: 'wallet-topup',
      invoiceNumber: `CREDIT-${Date.now().toString().slice(-4)}`,
      provider,
      amountVnd,
      status: 'succeeded',
      createdAt: new Date().toISOString(),
      settlementTimeMs: 790,
      payerAccount,
    };
    this.payments = [tx, ...this.payments];
    return { walletBalanceVnd: this.walletBalanceVnd, transaction: tx };
  }

  addInventoryItem(item: Omit<InventoryItem, 'id' | 'lastRestockedAt'>) {
    const created: InventoryItem = {
      ...item,
      id: `sku-${Date.now()}`,
      lastRestockedAt: new Date().toISOString(),
    };
    this.inventory = [created, ...this.inventory];
    this.movements = [
      {
        id: `mov-${Date.now()}`,
        itemId: created.id,
        sku: created.sku,
        itemName: created.name,
        type: 'restock',
        delta: created.currentStock,
        reason: 'Initial SKU registration',
        operator: 'admin@anphat-sme.vn',
        createdAt: new Date().toISOString(),
      },
      ...this.movements,
    ];
    return created;
  }

  adjustInventoryStock(
    id: string,
    delta: number,
    type: InventoryMovement['type'],
    reason: string
  ) {
    const idx = this.inventory.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const item = this.inventory[idx];
    const nextStock = Math.max(0, Math.min(item.maxCapacity, item.currentStock + delta));
    const actualDelta = nextStock - item.currentStock;
    this.inventory[idx] = {
      ...item,
      currentStock: nextStock,
      lastRestockedAt: type === 'restock' ? new Date().toISOString() : item.lastRestockedAt,
    };
    const movement: InventoryMovement = {
      id: `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      type,
      delta: actualDelta,
      reason,
      operator: 'admin@anphat-sme.vn',
      createdAt: new Date().toISOString(),
    };
    this.movements = [movement, ...this.movements].slice(0, 60);
    return { item: this.inventory[idx], movement };
  }

  addReportSchedule(schedule: Omit<ReportSchedule, 'id' | 'nextRunAt'>) {
    const created: ReportSchedule = {
      ...schedule,
      id: `rep-sched-${Date.now()}`,
      nextRunAt: new Date(Date.now() + 86400 * 1000).toISOString(),
    };
    this.reportSchedules = [created, ...this.reportSchedules];
    return created;
  }

  toggleReportSchedule(id: string, enabled: boolean) {
    const idx = this.reportSchedules.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.reportSchedules[idx] = { ...this.reportSchedules[idx], enabled };
    return this.reportSchedules[idx];
  }

  runScheduledReport(scheduleId: string): GeneratedReport | null {
    const idx = this.reportSchedules.findIndex((s) => s.id === scheduleId);
    if (idx === -1) return null;
    const schedule = this.reportSchedules[idx];
    const now = new Date().toISOString();
    this.reportSchedules[idx] = { ...schedule, lastRunAt: now };

    let csvContent = '';
    let rowCount = 0;
    let totalAmountVnd = 0;
    let summaryText = '';

    if (schedule.type === 'inventory_alert') {
      const rows = this.inventory.map((item) => {
        const ev = evaluateInventoryHealth(item);
        totalAmountVnd += ev.estimatedRestockCostVnd;
        return [
          item.sku,
          item.name,
          item.category,
          ev.availableStock,
          item.minThreshold,
          ev.health.toUpperCase(),
          ev.recommendedReorderQty,
          ev.estimatedRestockCostVnd,
        ];
      });
      rowCount = rows.length;
      csvContent = formatCsvReport(
        ['SKU', 'Item', 'Category', 'Available', 'MinThreshold', 'Health', 'RecommendedReorder', 'EstRestockCostVND'],
        rows
      );
      const alertCount = this.inventory.filter((i) => evaluateInventoryHealth(i).health !== 'optimal').length;
      summaryText = `${alertCount} SKU/capacity pools require attention; estimated restock budget ${totalAmountVnd.toLocaleString('en-US')} VND.`;
    } else if (schedule.type === 'monthly_vat') {
      const rows = this.invoices.map((inv) => {
        totalAmountVnd += inv.totalVnd;
        return [
          inv.invoiceNumber,
          inv.tenantName,
          inv.taxCode,
          inv.periodLabel,
          inv.status.toUpperCase(),
          inv.subtotalVnd,
          inv.vatAmountVnd,
          inv.totalVnd,
        ];
      });
      rowCount = rows.length;
      csvContent = formatCsvReport(
        ['InvoiceNo', 'Tenant', 'TaxCode', 'Period', 'Status', 'SubtotalVND', 'VAT_8pct_VND', 'TotalVND'],
        rows
      );
      summaryText = `Aggregated ${rowCount} commercial VAT invoices totaling ${totalAmountVnd.toLocaleString('en-US')} VND.`;
    } else {
      const rows = this.ledger.slice(0, 25).map((entry) => {
        totalAmountVnd += entry.totalVnd;
        return [
          entry.cycleWindow,
          entry.instanceName,
          entry.flavorName,
          entry.vmStatus,
          entry.computeVnd,
          entry.storageVnd,
          entry.networkVnd,
          entry.totalVnd,
        ];
      });
      rowCount = rows.length;
      csvContent = formatCsvReport(
        ['CycleWindow', 'Instance', 'Flavor', 'Status', 'ComputeVND', 'StorageVND', 'NetworkVND', 'TotalVND'],
        rows
      );
      summaryText = `Metered ${rowCount} OpenStack billing entries totaling ${totalAmountVnd.toLocaleString('en-US')} VND.`;
    }

    const generated: GeneratedReport = {
      id: `rep-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      scheduleId: schedule.id,
      title: schedule.name,
      type: schedule.type,
      format: schedule.format,
      generatedAt: now,
      rowCount,
      totalAmountVnd,
      summaryText,
      csvContent,
    };

    this.generatedReports = [generated, ...this.generatedReports].slice(0, 25);
    return generated;
  }
}
