import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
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
        deliveryChannelIds: ['channel-1'],
        isOwner: true,
      },
    ],
  },
};

const detail = {
  deliveryChannel: {
    id: 'channel-1',
    name: '展示会配信',
    readerDescription: '展示会読者',
  },
  integration: {
    mode: 'pull',
    endpointUrl: 'https://example.com/hook',
    credentialReference: 'secret-ref',
  },
};

const installFetch = (integration: typeof detail.integration | null) => {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      if (path === '/api/session')
        return new Response(JSON.stringify(session), { status: 200 });
      if (
        path === '/api/tenants/example-corp/delivery-channels/channel-1' &&
        !init?.method
      )
        return new Response(JSON.stringify({ ...detail, integration }), {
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

describe('delivery channel detail screen', () => {
  it('loads existing integration settings and saves them without changes', async () => {
    const fetchMock = installFetch(detail.integration);
    window.history.pushState(
      {},
      '',
      '/example-corp/delivery-channels/channel-1',
    );
    render(<App />);

    expect(
      await waitRendered(() => screen.getByRole('combobox', { name: '方式' })),
    ).toHaveValue('pull');
    expect(
      screen.getByRole('textbox', { name: 'エンドポイント URL' }),
    ).toHaveValue('https://example.com/hook');
    expect(
      screen.getByRole('textbox', { name: '認証情報の保存先' }),
    ).toHaveValue('secret-ref');

    await userEvent.setup().click(screen.getByRole('button', { name: '保存' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tenants/example-corp/delivery-channels/channel-1/integration',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          mode: 'pull',
          endpointUrl: 'https://example.com/hook',
          credentialReference: 'secret-ref',
        }),
      }),
    );
  });

  it('keeps default integration settings and saves null values when no integration exists', async () => {
    const fetchMock = installFetch(null);
    window.history.pushState(
      {},
      '',
      '/example-corp/delivery-channels/channel-1',
    );
    render(<App />);

    expect(
      await waitRendered(() => screen.getByRole('combobox', { name: '方式' })),
    ).toHaveValue('push');
    expect(
      screen.getByRole('textbox', { name: 'エンドポイント URL' }),
    ).toHaveValue('');
    expect(
      screen.getByRole('textbox', { name: '認証情報の保存先' }),
    ).toHaveValue('');

    await userEvent.setup().click(screen.getByRole('button', { name: '保存' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tenants/example-corp/delivery-channels/channel-1/integration',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          mode: 'push',
          endpointUrl: null,
          credentialReference: null,
        }),
      }),
    );
  });

  it('shows the error and does not reject when API token issuance is refused before an integration is saved', async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session), { status: 200 });
        if (
          path === '/api/tenants/example-corp/delivery-channels/channel-1' &&
          !init?.method
        )
          return new Response(
            JSON.stringify({ ...detail, integration: null }),
            { status: 200 },
          );
        if (
          path ===
          '/api/tenants/example-corp/delivery-channels/channel-1/integration/api-token'
        )
          return new Response(
            JSON.stringify({
              error: {
                code: 'integrationNotSaved',
                message: '連携設定を保存してからAPIトークンを発行してください',
              },
            }),
            { status: 409 },
          );
        return new Response('{}', { status: 200 });
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    const alertMock = vi
      .spyOn(window, 'alert')
      .mockImplementation(() => undefined);
    window.history.pushState(
      {},
      '',
      '/example-corp/delivery-channels/channel-1',
    );
    render(<App />);

    await userEvent
      .setup()
      .click(
        await waitRendered(() =>
          screen.getByRole('button', { name: 'APIトークンを発行' }),
        ),
      );

    expect(
      await waitRendered(
        () => alertMock.mock.calls.length > 0 && alertMock.mock.calls[0],
      ),
    ).toEqual(['連携設定を保存してからAPIトークンを発行してください']);
    expect(alertMock).toHaveBeenCalledTimes(1);
    alertMock.mockRestore();
  });
});
