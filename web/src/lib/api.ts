export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
function tenantSlugFromPath(): string {
  return window.location.pathname.split('/').filter(Boolean)[0] ?? '';
}

function tenantApiPath(path: string): string {
  return path.replace(
    /\/api\/tenants\/[^/]+\//,
    `/api/tenants/${tenantSlugFromPath()}/`,
  );
}
type TenantUnpaidListener = (tenantSlug: string) => void;
const tenantUnpaidListeners = new Set<TenantUnpaidListener>();

export function subscribeTenantUnpaid(
  listener: TenantUnpaidListener,
): () => void {
  tenantUnpaidListeners.add(listener);
  return () => {
    tenantUnpaidListeners.delete(listener);
  };
}

const tenantSlugFromRequestPath = (requestPath: string): string =>
  requestPath.match(/^\/api\/tenants\/([^/]+)\//)?.[1] ?? '';

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const requestPath = tenantApiPath(path);
  const response = await fetch(requestPath, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
    } | null;
    if (body?.error?.code === 'tenant_unpaid') {
      const tenantSlug = tenantSlugFromRequestPath(requestPath);
      tenantUnpaidListeners.forEach((listener) => listener(tenantSlug));
    }
    throw new ApiError(
      body?.error?.message ?? '通信に失敗しました',
      response.status,
      body?.error?.code ?? '',
    );
  }
  return response.status === 204 ? (null as T) : ((await response.json()) as T);
}
