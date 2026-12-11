export type OpenStackVmStatus = 'ACTIVE' | 'SHUTOFF' | 'BUILD' | 'ERROR';

export type OpenStackConnectionMode = 'mock' | 'real';

export interface OpenStackConnectionConfig {
  mode: OpenStackConnectionMode;
  cloudName: string;
  authUrl: string;
  regionName: string;
  projectName: string;
  username: string;
  lastVerifiedAt: string;
  keystoneStatus: 'connected' | 'simulated' | 'unreachable';
  services: {
    keystone: 'UP' | 'DOWN';
    nova: 'UP' | 'DOWN';
    neutron: 'UP' | 'DOWN';
    glance: 'UP' | 'DOWN';
    cinder: 'UP' | 'DOWN';
  };
}

export interface OpenStackFlavor {
  id: string;
  name: string;
  vcpus: number;
  ramMb: number;
  diskGb: number;
  hourlyRateVnd: number;
}

export interface OpenStackImage {
  id: string;
  name: string;
  status: 'active' | 'queued';
  minDiskGb: number;
  sizeMb: number;
  osDistro: string;
}

export interface OpenStackNetwork {
  id: string;
  name: string;
  status: 'ACTIVE' | 'DOWN';
  cidr: string;
  shared: boolean;
  external: boolean;
}

export type VmEnvironment = 'production' | 'staging' | 'dev';

export interface OpenStackInstance {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  environment: VmEnvironment;
  flavorId: string;
  imageId: string;
  networkId: string;
  status: OpenStackVmStatus;
  privateIp: string;
  floatingIp?: string;
  attachedVolumeGb: number;
  createdAt: string;
  uptimeHours: number;
  hostNode: string;
}

export interface BillingPolicy {
  shutoffRateRatio: number; // e.g., 0.20 (20% standby reservation fee)
  cinderGbHourlyVnd: number; // e.g., 25 VND per GB per hour
  floatingIpHourlyVnd: number; // e.g., 350 VND per hour
  vatRate: number; // e.g., 0.08 (8% VAT for Vietnam SME cloud services)
  currency: 'VND' | 'USD';
  usdExchangeRate: number;
  autoInvoiceDay: number;
  monthlyBudgetVnd: number;
}

export interface BillingLedgerEntry {
  id: string;
  idempotencyKey: string; // `${cycleWindow}:${instanceId}`
  cycleWindow: string; // ISO hour bucket e.g. 2026-12-06T14:00
  instanceId: string;
  instanceName: string;
  projectName: string;
  flavorName: string;
  vmStatus: OpenStackVmStatus;
  computeVnd: number;
  storageVnd: number;
  networkVnd: number;
  totalVnd: number;
  appliedRatio: number;
  createdAt: string;
}

export interface BillingCycleSummary {
  cycleWindow: string;
  executedAt: string;
  processedInstances: number;
  newEntriesCount: number;
  skippedIdempotentCount: number;
  excludedCount: number;
  totalCycleBilledVnd: number;
  newEntries: BillingLedgerEntry[];
}

export type InvoiceStatus = 'paid' | 'pending' | 'overdue' | 'draft';

export interface InvoiceLineItem {
  id: string;
  description: string;
  category: 'compute' | 'storage' | 'network' | 'inventory_sku';
  quantity: number;
  unitLabel: string;
  unitPriceVnd: number;
  amountVnd: number;
}

export interface Invoice {
  source?: 'ledger';
  id: string;
  invoiceNumber: string;
  tenantName: string;
  taxCode: string;
  projectName: string;
  periodLabel: string;
  issuedAt: string;
  dueDate: string;
  paidAt?: string;
  paymentMethod?: PaymentGatewayProvider;
  status: InvoiceStatus;
  subtotalVnd: number;
  vatRate: number;
  vatAmountVnd: number;
  totalVnd: number;
  items: InvoiceLineItem[];
}

export type PaymentGatewayProvider = 'vnpay' | 'momo' | 'stripe' | 'vietqr' | 'credit_balance';

export interface PaymentTransaction {
  id: string;
  transactionRef: string;
  invoiceId: string;
  invoiceNumber: string;
  provider: PaymentGatewayProvider;
  amountVnd: number;
  status: 'succeeded' | 'pending' | 'failed';
  createdAt: string;
  settlementTimeMs: number;
  payerAccount: string;
}

export type InventoryCategory =
  | 'compute_pool'
  | 'storage_pool'
  | 'network_pool'
  | 'license_sku'
  | 'hardware_node';

export type InventoryHealth = 'optimal' | 'low' | 'critical';

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  currentStock: number;
  reservedStock: number;
  minThreshold: number;
  maxCapacity: number;
  dailyBurnRate: number;
  unitCostVnd: number;
  supplier: string;
  linkedOpenStackResource: string;
  autoReorderEnabled: boolean;
  lastRestockedAt: string;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  type: 'restock' | 'allocation' | 'release' | 'adjustment';
  delta: number;
  reason: string;
  operator: string;
  createdAt: string;
}

export type ReportFrequency = 'daily' | 'weekly' | 'monthly';
export type ReportType = 'daily_burn' | 'weekly_finops' | 'monthly_vat' | 'inventory_alert';

export interface ReportSchedule {
  id: string;
  name: string;
  type: ReportType;
  frequency: ReportFrequency;
  format: 'csv' | 'json';
  recipients: string;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt?: string;
}

export interface GeneratedReport {
  id: string;
  scheduleId: string;
  title: string;
  type: ReportType;
  format: 'csv' | 'json';
  generatedAt: string;
  rowCount: number;
  totalAmountVnd: number;
  summaryText: string;
  csvContent: string;
}

export interface SpendTimePoint {
  label: string;
  computeVnd: number;
  storageVnd: number;
  networkVnd: number;
  inventoryVnd: number;
  totalVnd: number;
  budgetTargetVnd: number;
}

export interface BudgetGuardrailConfig {
  enabled: boolean;
  warningThresholdPct: number;
  autoStopThresholdPct: number;
  targetEnvironments: VmEnvironment[];
  notifyEmails: string;
  lastEvaluatedAt: string;
  currentStatus: 'nominal' | 'warning' | 'breached';
}

export interface GuardrailEvent {
  id: string;
  timestamp: string;
  spendPct: number;
  thresholdPct: number;
  actionTaken: 'warning_alert' | 'auto_shutoff' | 'manual_enforce';
  stoppedInstanceNames: string[];
  hourlySavingsVnd: number;
  message: string;
}

export interface ComputeSchedule {
  id: string;
  name: string;
  enabled: boolean;
  startTime: string; // HH:MM e.g. 07:30
  stopTime: string; // HH:MM e.g. 20:00
  daysOfWeek: 'Mon–Fri' | 'Daily';
  targetInstanceIds: string[];
  lastAction?: 'start' | 'stop';
  lastExecutedAt?: string;
}

export interface DashboardSnapshot {
  connection: OpenStackConnectionConfig;
  policy: BillingPolicy;
  walletBalanceVnd: number;
  flavors: OpenStackFlavor[];
  images: OpenStackImage[];
  networks: OpenStackNetwork[];
  instances: OpenStackInstance[];
  ledger: BillingLedgerEntry[];
  invoices: Invoice[];
  payments: PaymentTransaction[];
  inventory: InventoryItem[];
  movements: InventoryMovement[];
  reportSchedules: ReportSchedule[];
  generatedReports: GeneratedReport[];
  spendSeries: SpendTimePoint[];
  budgetGuardrail: BudgetGuardrailConfig;
  guardrailEvents: GuardrailEvent[];
  computeSchedules: ComputeSchedule[];
}
