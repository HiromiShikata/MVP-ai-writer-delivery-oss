import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('resolves a successful 202 response with an empty body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 202 })),
    );
    window.history.pushState({}, '', '/example-corp/writers/writer-1');

    await expect(
      apiRequest('/api/tenants/example-corp/writers/writer-1/style-guides', {
        method: 'POST',
      }),
    ).resolves.toBeNull();
  });

  it('resolves a successful 202 response with its parsed JSON body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: 'guide-1' }), {
            status: 202,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    window.history.pushState({}, '', '/example-corp/writers/writer-1');

    await expect(
      apiRequest<{ id: string }>(
        '/api/tenants/example-corp/writers/writer-1/style-guides',
        { method: 'POST' },
      ),
    ).resolves.toEqual({ id: 'guide-1' });
  });
});
