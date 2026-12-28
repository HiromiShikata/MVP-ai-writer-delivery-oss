import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';

const session = {
  user: {
    id: 'user-1',
    name: '例 担当者',
    email: 'owner@example-corp.example',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: 'Example Corp',
        roleNames: ['Owner'],
        permissions: [],
        deliveryChannelIds: ['channel-saved', 'channel-unsaved'],
        isOwner: true,
      },
    ],
  },
};

const list = {
  items: [
    {
      id: 'channel-saved',
      tenantId: 'tenant-1',
      name: '連携保存済みの配信',
      readerDescription: '展示会読者',
      hasIntegration: true,
    },
    {
      id: 'channel-unsaved',
      tenantId: 'tenant-1',
      name: '連携未保存の配信',
      readerDescription: '展示会読者',
      hasIntegration: false,
    },
  ],
  total: 2,
};

const installFetch = () => {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      if (path === '/api/session')
        return new Response(JSON.stringify(session), { status: 200 });
      if (
        path === '/api/tenants/example-corp/delivery-channels' &&
        !init?.method
      )
        return new Response(JSON.stringify(list), { status: 200 });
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

describe('delivery channel list screen', () => {
  it('shows 設定済み for a channel with a saved integration and 未設定 for one without', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/delivery-channels');
    render(<App />);

    const savedRow = (
      await screen.findByText('連携保存済みの配信', undefined, {
        timeout: 5000,
      })
    ).closest('tr');
    const unsavedRow = screen.getByText('連携未保存の配信').closest('tr');
    expect(savedRow).not.toBeNull();
    expect(unsavedRow).not.toBeNull();
    expect(
      within(savedRow as HTMLElement).getByText('設定済み'),
    ).toBeInTheDocument();
    expect(
      within(unsavedRow as HTMLElement).getByText('未設定'),
    ).toBeInTheDocument();
    expect(within(savedRow as HTMLElement).queryByText('未設定')).toBeNull();
    expect(
      within(unsavedRow as HTMLElement).queryByText('設定済み'),
    ).toBeNull();
  });
});
