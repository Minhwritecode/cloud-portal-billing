export interface Session {
  username: string;
  project: string;
  mode: 'mock' | 'real';
  pricingAdmin: boolean;
}
export interface Resource {
  id: string;
  name: string;
}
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
  cycleWindow: string;
  instanceId: string;
  instanceName: string;
  flavorName: string;
  vmStatus: string;
  computeVnd: number;
  storageVnd: number;
  networkVnd: number;
  totalVnd: number;
}
export interface History {
  entries: Entry[];
  totalVnd: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
  override toString(): string {
    return this.message;
  }
}

export function api<T = void>(
  path: string,
  data?: object,
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE',
): Promise<T>;
export async function api(
  path: string,
  data?: object,
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE',
): Promise<unknown> {
  const verb = method ?? (data === undefined ? 'GET' : 'POST');
  let response: Response;
  try {
    response = await fetch(
      '/api' + path,
      verb === 'GET' && data === undefined
        ? {}
        : {
            method: verb,
            headers: {
              ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
              'X-Portal-Request': '1',
            },
            ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
          },
    );
  } catch {
    throw new ApiError(
      0,
      'Không thể kết nối tới máy chủ Flask API (cổng 8000). Vui lòng kiểm tra python run.py.',
    );
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const fallback =
      response.status >= 500 && !payload.message
        ? 'Máy chủ API chưa phản hồi (HTTP ' + response.status + '). Kiểm tra dịch vụ Flask ở cổng 8000.'
        : `HTTP ${response.status}`;
    throw new ApiError(response.status, payload.message || fallback);
  }
  return response.status === 204 || response.status === 202 ? undefined : response.json();
}

export { formatMoney as money } from './format';
