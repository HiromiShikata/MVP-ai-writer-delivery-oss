import { vi } from 'vitest';

export type StubbedCall = { key: string; body: unknown };
export type StubbedResponse = { status?: number; body?: unknown };
export type StubbedRoutes = Record<string, (body: unknown) => StubbedResponse>;

export function installFetchRoutes(routes: StubbedRoutes): StubbedCall[] {
  const calls: StubbedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://writer.example.test');
      const key = `${init?.method ?? 'GET'} ${url.pathname}`;
      const body: unknown = init?.body
        ? JSON.parse(String(init.body))
        : undefined;
      calls.push({ key, body });
      const handler = routes[key];
      const response: StubbedResponse = handler ? handler(body) : {};
      const status = response.status ?? 200;
      return new Response(
        status === 204 ? null : JSON.stringify(response.body ?? {}),
        { status, headers: { 'Content-Type': 'application/json' } },
      );
    }),
  );
  return calls;
}
