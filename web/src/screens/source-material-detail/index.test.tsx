import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';
import { warmUpScreen } from '../../testing/warmUpScreen';

const session = {
  user: {
    id: 'user-1',
    name: '架空制作担当者',
    email: 'owner@example-corp.example',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: '架空制作株式会社',
        roleNames: ['Owner'],
        permissions: [],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
};

const material = {
  title: 'Example Event 2026',
  kind: 'exhibition',
  source: '試験資料',
  body: 'Example article body',
  importedAt: '2026-12-27T00:00:00.000Z',
};

const installFetch = (deleteResponse: Response) => {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      if (path === '/api/session')
        return new Response(JSON.stringify(session), { status: 200 });
      if (
        path === '/api/tenants/example-corp/source-materials/material-1' &&
        !init?.method
      )
        return new Response(JSON.stringify(material), { status: 200 });
      if (
        path === '/api/tenants/example-corp/source-materials/material-1' &&
        init?.method === 'DELETE'
      )
        return deleteResponse;
      if (path === '/api/tenants/example-corp/source-materials')
        return new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
        });
      return new Response('{}', { status: 200 });
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('source material detail screen', () => {
  beforeAll(async () => {
    installFetch(new Response(null, { status: 204 }));
    await warmUpScreen(
      '/example-corp/source-materials/material-1',
      () => screen.queryByText(material.body) !== null,
    );
  });

  it('deletes the source material and navigates to the tenant material list', async () => {
    const fetchMock = installFetch(new Response(null, { status: 204 }));
    window.history.pushState(
      {},
      '',
      '/example-corp/source-materials/material-1',
    );
    render(<App />);

    await waitRendered(() => screen.getByText(material.body));
    await userEvent.setup().click(screen.getByRole('button', { name: '削除' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tenants/example-corp/source-materials/material-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('heading', { name: /素材一覧/ }),
      ),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/example-corp/source-materials');
  });

  it('keeps the source material visible and shows an error when deletion fails', async () => {
    const fetchMock = installFetch(
      new Response(
        JSON.stringify({ error: { message: '削除に失敗しました' } }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    window.history.pushState(
      {},
      '',
      '/example-corp/source-materials/material-1',
    );
    render(<App />);

    await waitRendered(() => screen.getByText(material.body));
    await userEvent.setup().click(screen.getByRole('button', { name: '削除' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tenants/example-corp/source-materials/material-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(
      await waitRendered(() => screen.getByText('削除に失敗しました')),
    ).toBeInTheDocument();
    expect(screen.getByText(material.body)).toBeInTheDocument();
    expect(window.location.pathname).toBe(
      '/example-corp/source-materials/material-1',
    );
  });
});
