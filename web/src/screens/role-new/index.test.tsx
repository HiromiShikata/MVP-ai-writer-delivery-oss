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
        permissions: ['roleManagement'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('role creation screen', () => {
  it('shows the server conflict message when role creation is rejected', async () => {
    const serverMessage = 'このロール名は予約されています';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session), { status: 200 });
        if (
          path === '/api/tenants/example-corp/roles' &&
          init?.method === 'POST'
        )
          return new Response(
            JSON.stringify({
              error: { code: 'conflict', message: serverMessage },
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        return new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    window.history.pushState({}, '', '/example-corp/roles/new');
    render(<App />);

    const name = await waitRendered(() =>
      screen.getByRole('textbox', { name: '名前' }),
    );
    await import('@testing-library/user-event').then(
      async ({ default: userEvent }) => {
        const user = userEvent.setup();
        await user.type(name, 'Owner');
        await user.click(screen.getByRole('button', { name: '作成' }));
      },
    );

    expect(
      await waitRendered(() => screen.getByText(serverMessage)),
    ).toBeInTheDocument();
    expect(screen.queryByText('通信に失敗しました')).not.toBeInTheDocument();
  });
});
