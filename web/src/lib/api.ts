export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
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
      error?: { message?: string };
    } | null;
    throw new ApiError(
      body?.error?.message ?? '通信に失敗しました',
      response.status,
    );
  }
  return response.status === 204 ? (null as T) : ((await response.json()) as T);
}
