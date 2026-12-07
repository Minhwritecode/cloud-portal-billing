import { Inject, Injectable } from '@nestjs/common';
import type { OpenStackConnectionMode, OpenStackInstance, VmEnvironment } from '../lib/types';
import { StoreService } from './store.service';

@Injectable()
export class OpenStackService {
  constructor(@Inject(StoreService) private readonly store: StoreService) {}

  async testConnection(params: {
    mode: OpenStackConnectionMode;
    authUrl: string;
    projectName: string;
    username: string;
    password?: string;
    regionName?: string;
  }) {
    if (params.mode === 'mock') {
      return this.store.updateConnection({
        mode: 'mock',
        authUrl: params.authUrl,
        projectName: params.projectName,
        username: params.username,
        regionName: params.regionName || 'RegionOne',
        keystoneStatus: 'simulated',
        services: {
          keystone: 'UP',
          nova: 'UP',
          neutron: 'UP',
          glance: 'UP',
          cinder: 'UP',
        },
      });
    }

    // Real Keystone v3 Authentication probe (from clouds.yaml / DevStack /identity/v3)
    const tokenEndpoint = `${params.authUrl.replace(/\/$/, '')}/auth/tokens`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          auth: {
            identity: {
              methods: ['password'],
              password: {
                user: {
                  name: params.username,
                  domain: { name: 'Default' },
                  password: params.password || '',
                },
              },
            },
            scope: {
              project: {
                name: params.projectName,
                domain: { name: 'Default' },
              },
            },
          },
        }),
      });
      clearTimeout(timer);

      if (res.ok) {
        return this.store.updateConnection({
          mode: 'real',
          authUrl: params.authUrl,
          projectName: params.projectName,
          username: params.username,
          regionName: params.regionName || 'RegionOne',
          keystoneStatus: 'connected',
          services: {
            keystone: 'UP',
            nova: 'UP',
            neutron: 'UP',
            glance: 'UP',
            cinder: 'UP',
          },
        });
      }
    } catch {
      // Unreachable DevStack host in isolated sandbox — surface status cleanly
    }

    return this.store.updateConnection({
      mode: 'real',
      authUrl: params.authUrl,
      projectName: params.projectName,
      username: params.username,
      regionName: params.regionName || 'RegionOne',
      keystoneStatus: 'unreachable',
      services: {
        keystone: 'DOWN',
        nova: 'DOWN',
        neutron: 'DOWN',
        glance: 'DOWN',
        cinder: 'DOWN',
      },
    });
  }

  createInstance(input: {
    name: string;
    flavorId: string;
    imageId: string;
    networkId: string;
    environment?: VmEnvironment;
    attachedVolumeGb: number;
    assignFloatingIp: boolean;
  }): OpenStackInstance {
    const id = `vm-${Date.now().toString().slice(-6)}`;
    const octet = 50 + Math.floor(Math.random() * 180);
    const created: OpenStackInstance = {
      id,
      name: input.name.trim(),
      projectId: 'proj-sme-01',
      projectName: this.store.getConnection().projectName === 'demo' ? 'AnPhat Commerce SME' : this.store.getConnection().projectName,
      environment: input.environment ?? 'staging',
      flavorId: input.flavorId,
      imageId: input.imageId,
      networkId: input.networkId,
      status: 'BUILD',
      privateIp: input.networkId === 'net-shared' ? `172.24.4.${octet}` : `10.0.0.${octet}`,
      floatingIp: input.assignFloatingIp ? `203.113.10.${octet}` : undefined,
      attachedVolumeGb: input.attachedVolumeGb,
      createdAt: new Date().toISOString(),
      uptimeHours: 0,
      hostNode: Math.random() > 0.5 ? 'compute-rack-01' : 'compute-rack-02',
    };

    this.store.addInstance(created);

    // Simulate Nova BUILD -> ACTIVE transition as documented in docs/test-plan.md
    setTimeout(() => {
      this.store.updateInstanceStatus(created.id, 'ACTIVE');
    }, 2000);

    return created;
  }

  performAction(id: string, action: 'start' | 'stop' | 'reboot' | 'delete') {
    if (action === 'delete') {
      return this.store.deleteInstance(id);
    }
    if (action === 'start') {
      return this.store.updateInstanceStatus(id, 'ACTIVE');
    }
    if (action === 'stop') {
      return this.store.updateInstanceStatus(id, 'SHUTOFF');
    }
    if (action === 'reboot') {
      this.store.updateInstanceStatus(id, 'BUILD');
      setTimeout(() => {
        this.store.updateInstanceStatus(id, 'ACTIVE');
      }, 1400);
      return this.store.getInstances().find((i) => i.id === id) ?? null;
    }
    return null;
  }

  getConsoleLog(id: string): string[] | null {
    const vm = this.store.getInstances().find((i) => i.id === id);
    if (!vm) return null;
    if (vm.status === 'ERROR') {
      return [
        `[    0.000000] Linux version 6.8.0-45-generic (openstack-nova@${vm.hostNode})`,
        `[    1.214011] cloud-init[412]: Fetching metadata from http://169.254.169.254/2009-04-04/meta-data`,
        `[    4.892014] nova-compute[1128]: ERROR VIF plug failed for port on network ${vm.networkId}`,
        `[    4.895102] Instance ${vm.name} (${vm.id}) transitioned to ERROR — excluded from billing per Phase 4 policy`,
      ];
    }
    return [
      `[    0.000000] Linux version 6.8.0-45-generic (openstack-nova@${vm.hostNode})`,
      `[    0.842100] virtio_net: eth0 IPv4=${vm.privateIp}${vm.floatingIp ? ` floating=${vm.floatingIp}` : ''}`,
      `[    1.310045] virtio_blk: /dev/vdb Cinder volume attached (${vm.attachedVolumeGb} GiB)`,
      `[    2.190441] cloud-init[518]: Cloud-init finished at ${vm.createdAt}`,
      `[    2.210009] systemd[1]: Reached target Multi-User System. State=${vm.status}`,
    ];
  }
}
