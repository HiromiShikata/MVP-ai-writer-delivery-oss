import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';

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

const materials = {
  items: [
    {
      id: 'material-1',
      kind: 'exhibition',
      title: 'Example Event 2026',
      importedAt: '2026-12-27T00:00:00.000Z',
    },
  ],
  total: 1,
};

const installFetch = () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'https://writer.example.test')
      .pathname;
    if (path === '/api/session')
      return new Response(JSON.stringify(session), { status: 200 });
    if (path === '/api/tenants/example-corp/source-materials')
      return new Response(JSON.stringify(materials), { status: 200 });
    return new Response('{}', { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('source material list screen', () => {
  it('shows the import time in Japan Standard Time', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/source-materials');
    render(<App />);

    await waitRendered(() => screen.getByText('Example Event 2026'));
    expect(screen.getByText(/2026\/12\/27 9:00/)).toBeInTheDocument();
  });
});
