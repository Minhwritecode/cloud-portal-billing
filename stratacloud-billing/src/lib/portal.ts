export interface Session { username: string; project: string; mode: 'mock' | 'real'; pricingAdmin: boolean }
export interface Resource { id: string; name: string }
export interface Catalog {
  images: Resource[];
  flavors: (Resource & { hourlyRateVnd: number | null; vcpus: number; ramMb: number; diskGb: number })[];
  networks: Resource[];
}
export interface Vm extends Resource {
  status: string;
  flavor: string;
  image: string | null;
  addresses: string[];
  attachedVolumeGb: number;
  floatingIp: boolean;
}
export interface Entry {
  cycleWindow: string; instanceId: string; instanceName: string; flavorName: string;
  vmStatus: string; computeVnd: number; storageVnd: number; networkVnd: number; totalVnd: number;
}
export interface History { entries: Entry[]; totalVnd: number }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function api<T = void>(path: string, data?: object): Promise<T>;
export async function api(path: string, data?: object): Promise<unknown> {
  const response = await fetch('/api' + path, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1' },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(response.status, payload.message || `HTTP ${response.status}`);
  }
  return response.status === 204 || response.status === 202 ? undefined : response.json();
}
export { formatMoney as money } from './format';
