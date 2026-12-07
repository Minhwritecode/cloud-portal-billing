import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type {
  BillingPolicy,
  BudgetGuardrailConfig,
  InventoryCategory,
  OpenStackConnectionMode,
  PaymentGatewayProvider,
  ReportFrequency,
  ReportType,
  VmEnvironment,
} from '../lib/types';
import { OpenStackService } from './openstack.service';
import { StoreService } from './store.service';

@Controller('api')
export class PortalController {
  constructor(
    @Inject(StoreService) private readonly store: StoreService,
    @Inject(OpenStackService) private readonly openstack: OpenStackService
  ) {}

  @Get('health')
  health() {
    const conn = this.store.getConnection();
    return {
      status: 'ok',
      service: 'cloud-portal-billing',
      backend: 'nestjs',
      openstackMode: conn.mode,
      keystoneStatus: conn.keystoneStatus,
    };
  }

  @Get('dashboard')
  getDashboard() {
    return this.store.getSnapshot();
  }

  @Post('openstack/connection')
  async updateConnection(
    @Body()
    body: {
      mode: OpenStackConnectionMode;
      authUrl: string;
      projectName: string;
      username: string;
      password?: string;
      regionName?: string;
    }
  ) {
    if (!body?.authUrl?.trim() || !body?.projectName?.trim() || !body?.username?.trim()) {
      throw new BadRequestException('authUrl, projectName, and username are required');
    }
    return this.openstack.testConnection(body);
  }

  @Post('openstack/instances')
  createInstance(
    @Body()
    body: {
      name: string;
      flavorId: string;
      imageId: string;
      networkId: string;
      environment?: VmEnvironment;
      attachedVolumeGb?: number;
      assignFloatingIp?: boolean;
    }
  ) {
    if (!body?.name?.trim()) {
      throw new BadRequestException('Instance name is required');
    }
    const validFlavor = this.store.getFlavors().some((f) => f.id === body.flavorId);
    const validImage = this.store.getImages().some((i) => i.id === body.imageId);
    const validNetwork = this.store.getNetworks().some((n) => n.id === body.networkId);
    if (!validFlavor || !validImage || !validNetwork) {
      throw new BadRequestException('Invalid flavorId, imageId, or networkId');
    }
    return this.openstack.createInstance({
      name: body.name,
      flavorId: body.flavorId,
      imageId: body.imageId,
      networkId: body.networkId,
      environment: body.environment,
      attachedVolumeGb: Math.max(0, Number(body.attachedVolumeGb ?? 40)),
      assignFloatingIp: Boolean(body.assignFloatingIp),
    });
  }

  @Post('openstack/instances/:id/action')
  instanceAction(
    @Param('id') id: string,
    @Body() body: { action: 'start' | 'stop' | 'reboot' | 'delete' }
  ) {
    if (!['start', 'stop', 'reboot', 'delete'].includes(body?.action)) {
      throw new BadRequestException('Invalid VM action');
    }
    const result = this.openstack.performAction(id, body.action);
    if (!result) {
      throw new NotFoundException(`Instance ${id} not found`);
    }
    return result;
  }

  @Get('openstack/instances/:id/console')
  getConsole(@Param('id') id: string) {
    const lines = this.openstack.getConsoleLog(id);
    if (!lines) {
      throw new NotFoundException(`Instance ${id} not found`);
    }
    return { id, lines };
  }

  @Post('billing/run-cycle')
  runBillingCycle(@Body() body?: { cycleWindow?: string }) {
    const now = new Date();
    const defaultWindow = `${now.toISOString().slice(0, 13)}:00`;
    const cycleWindow = body?.cycleWindow?.trim() || defaultWindow;
    return this.store.runBillingCycle(cycleWindow);
  }

  @Patch('billing/policy')
  updatePolicy(@Body() body: Partial<BillingPolicy>) {
    if (
      body.shutoffRateRatio !== undefined &&
      (body.shutoffRateRatio < 0 || body.shutoffRateRatio > 1)
    ) {
      throw new BadRequestException('shutoffRateRatio must be between 0 and 1');
    }
    return this.store.updatePolicy(body);
  }

  @Post('invoices/generate')
  generateInvoice(
    @Body() body: { tenantName: string; taxCode: string; periodLabel: string }
  ) {
    if (!body?.tenantName?.trim() || !body?.taxCode?.trim() || !body?.periodLabel?.trim()) {
      throw new BadRequestException('tenantName, taxCode, and periodLabel are required');
    }
    return this.store.generateInvoice(
      body.tenantName.trim(),
      body.taxCode.trim(),
      body.periodLabel.trim()
    );
  }

  @Post('invoices/:id/pay')
  payInvoice(
    @Param('id') id: string,
    @Body() body: { provider: PaymentGatewayProvider; payerAccount: string }
  ) {
    if (!body?.provider || !body?.payerAccount?.trim()) {
      throw new BadRequestException('provider and payerAccount are required');
    }
    const res = this.store.payInvoice(id, body.provider, body.payerAccount.trim());
    if (!res) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }
    if ('error' in res) {
      throw new BadRequestException(res.error);
    }
    return res;
  }

  @Post('wallet/topup')
  topUpWallet(
    @Body()
    body: {
      amountVnd: number;
      provider: PaymentGatewayProvider;
      payerAccount: string;
    }
  ) {
    const amount = Number(body?.amountVnd);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('amountVnd must be a positive number');
    }
    if (!body?.provider || !body?.payerAccount?.trim()) {
      throw new BadRequestException('provider and payerAccount are required');
    }
    return this.store.topUpWallet(amount, body.provider, body.payerAccount.trim());
  }

  @Post('inventory')
  createInventoryItem(
    @Body()
    body: {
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
    }
  ) {
    if (!body?.sku?.trim() || !body?.name?.trim() || !body?.unit?.trim()) {
      throw new BadRequestException('sku, name, and unit are required');
    }
    return this.store.addInventoryItem({
      ...body,
      sku: body.sku.trim(),
      name: body.name.trim(),
      unit: body.unit.trim(),
      currentStock: Math.max(0, Number(body.currentStock || 0)),
      reservedStock: Math.max(0, Number(body.reservedStock || 0)),
      minThreshold: Math.max(1, Number(body.minThreshold || 5)),
      maxCapacity: Math.max(1, Number(body.maxCapacity || 50)),
      dailyBurnRate: Math.max(0, Number(body.dailyBurnRate || 0)),
      unitCostVnd: Math.max(0, Number(body.unitCostVnd || 0)),
      supplier: body.supplier?.trim() || 'Direct Vendor',
      linkedOpenStackResource: body.linkedOpenStackResource?.trim() || 'nova:general',
      autoReorderEnabled: Boolean(body.autoReorderEnabled),
    });
  }

  @Post('inventory/:id/restock')
  restockInventory(
    @Param('id') id: string,
    @Body() body: { quantity: number; reason?: string }
  ) {
    const qty = Number(body?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('Restock quantity must be positive');
    }
    const res = this.store.adjustInventoryStock(
      id,
      qty,
      'restock',
      body?.reason?.trim() || 'Smart reorder replenishment'
    );
    if (!res) {
      throw new NotFoundException(`Inventory item ${id} not found`);
    }
    return res;
  }

  @Post('inventory/:id/consume')
  consumeInventory(
    @Param('id') id: string,
    @Body() body: { quantity: number; reason?: string }
  ) {
    const qty = Number(body?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('Allocation quantity must be positive');
    }
    const res = this.store.adjustInventoryStock(
      id,
      -qty,
      'allocation',
      body?.reason?.trim() || 'SME department allocation'
    );
    if (!res) {
      throw new NotFoundException(`Inventory item ${id} not found`);
    }
    return res;
  }

  @Post('reports/schedules')
  createReportSchedule(
    @Body()
    body: {
      name: string;
      type: ReportType;
      frequency: ReportFrequency;
      format: 'csv' | 'json';
      recipients: string;
    }
  ) {
    if (!body?.name?.trim() || !body?.recipients?.trim()) {
      throw new BadRequestException('name and recipients are required');
    }
    return this.store.addReportSchedule({
      name: body.name.trim(),
      type: body.type || 'daily_burn',
      frequency: body.frequency || 'daily',
      format: body.format || 'csv',
      recipients: body.recipients.trim(),
      enabled: true,
    });
  }

  @Patch('reports/schedules/:id')
  toggleSchedule(@Param('id') id: string, @Body() body: { enabled: boolean }) {
    const res = this.store.toggleReportSchedule(id, Boolean(body?.enabled));
    if (!res) {
      throw new NotFoundException(`Schedule ${id} not found`);
    }
    return res;
  }

  @Post('reports/run/:scheduleId')
  runSchedule(@Param('scheduleId') scheduleId: string) {
    const report = this.store.runScheduledReport(scheduleId);
    if (!report) {
      throw new NotFoundException(`Schedule ${scheduleId} not found`);
    }
    return report;
  }

  @Patch('automation/guardrail')
  updateGuardrail(@Body() body: Partial<BudgetGuardrailConfig>) {
    if (
      body.warningThresholdPct !== undefined &&
      (body.warningThresholdPct < 10 || body.warningThresholdPct > 100)
    ) {
      throw new BadRequestException('warningThresholdPct must be between 10 and 100');
    }
    return this.store.updateGuardrailConfig(body);
  }

  @Post('automation/guardrail/evaluate')
  evaluateGuardrail(@Body() body?: { forceBreachTest?: boolean }) {
    return this.store.evaluateAndEnforceGuardrail(Boolean(body?.forceBreachTest));
  }

  @Post('automation/schedules')
  createComputeSchedule(
    @Body()
    body: {
      name: string;
      startTime: string;
      stopTime: string;
      daysOfWeek: 'Mon–Fri' | 'Daily';
      targetInstanceIds: string[];
    }
  ) {
    if (!body?.name?.trim() || !body?.startTime || !body?.stopTime) {
      throw new BadRequestException('name, startTime, and stopTime are required');
    }
    if (!Array.isArray(body.targetInstanceIds) || body.targetInstanceIds.length === 0) {
      throw new BadRequestException('Select at least one target OpenStack VM');
    }
    return this.store.addComputeSchedule({
      name: body.name.trim(),
      enabled: true,
      startTime: body.startTime,
      stopTime: body.stopTime,
      daysOfWeek: body.daysOfWeek || 'Mon–Fri',
      targetInstanceIds: body.targetInstanceIds,
    });
  }

  @Patch('automation/schedules/:id')
  toggleComputeSchedule(@Param('id') id: string, @Body() body: { enabled: boolean }) {
    const res = this.store.toggleComputeSchedule(id, Boolean(body?.enabled));
    if (!res) {
      throw new NotFoundException(`Compute schedule ${id} not found`);
    }
    return res;
  }

  @Post('automation/schedules/:id/execute')
  executeComputeSchedule(
    @Param('id') id: string,
    @Body() body: { action: 'start' | 'stop' }
  ) {
    if (body?.action !== 'start' && body?.action !== 'stop') {
      throw new BadRequestException('action must be start or stop');
    }
    const res = this.store.executeComputeSchedule(id, body.action);
    if (!res) {
      throw new NotFoundException(`Compute schedule ${id} not found`);
    }
    return res;
  }
}
