import { afterEach, describe, expect, it, vi } from 'vitest';

const renderMock = vi.hoisted(() => vi.fn());
vi.mock('react-dom/client', () => ({
  createRoot: () => ({ render: renderMock }),
}));

describe('browser entrypoint', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('mounts the application into the root element', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ user: null }), { status: 200 }),
      ),
    );
    vi.stubGlobal('document', document);
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    await import('./main');
    expect(renderMock).toHaveBeenCalledOnce();
    expect(renderMock.mock.calls[0][0]).toBeTruthy();
  });
});
