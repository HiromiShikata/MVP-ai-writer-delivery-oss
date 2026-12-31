import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import userEvent from '@testing-library/user-event';
import { waitRendered } from '../../testing/waitRendered';
const session = {
  user: {
    id: 'admin-1',
    name: '架空制作管理者',
    email: 'admin@example-corp.example',
    isSuperAdmin: true,
    tenants: [],
  },
  featureFlags: { webOperationMenusEnabled: true },
};
function installFetch(
  status = 'active',
  currentSession = session,
  statusResponse = 200,
) {
  let currentStatus = status;
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      calls.push({ path, init });
      if (path === '/api/session')
        return new Response(JSON.stringify(currentSession));
      if (path === '/api/admin/tenants/example-corp')
        return new Response(
          JSON.stringify({
            tenant: {
              id: 'tenant-1',
              name: '架空制作株式会社',
              slug: 'example-corp',
              status: currentStatus,
            },
            users: [
              {
                id: 'user-1',
                name: '架空制作担当者',
                email: 'admin@example-corp.example',
                status: 'active',
                roleNames: [],
              },
            ],
          }),
        );
      if (path.endsWith('/status'))
        currentStatus = currentStatus === 'active' ? 'suspended' : 'active';
      if (path.endsWith('/status'))
        return new Response(
          JSON.stringify({
            id: 'tenant-1',
            name: '架空制作株式会社',
            slug: 'example-corp',
            status: currentStatus,
          }),
          { status: statusResponse },
        );
      return new Response(JSON.stringify({ items: [], total: 0 }));
    }),
  );
  return calls;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe('admin tenant detail screen', () => {
  it('keeps the existing tenant detail layout while the operations menu is closed', async () => {
    installFetch();
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const heading = await waitRendered(() =>
      screen.getByRole('heading', {
        name: '架空制作株式会社',
      }),
    );
    const header = heading.closest('.page-header') as HTMLElement;
    expect(heading).toBeInTheDocument();
    expect(screen.getAllByText('ユーザー').length).toBeGreaterThan(0);
    expect(screen.getByText('1 件')).toBeInTheDocument();
    expect(
      within(header).queryByRole('button', { name: 'テナントを停止' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '確認' }),
    ).not.toBeInTheDocument();
  });

  it('opens the SuperAdmin menu, asks for confirmation, and suspends the tenant', async () => {
    const calls = installFetch();
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const user = (await import('@testing-library/user-event')).default.setup();

    expect(
      await waitRendered(() =>
        screen.getByRole('heading', { name: '架空制作株式会社' }),
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'テナントを停止' }));
    expect(
      screen.getByRole('heading', { name: 'テナントを停止' }),
    ).toBeInTheDocument();
    expect(screen.getByText('テナントを停止しますか？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '確認' }));

    await waitRendered(() => {
      expect(
        calls.some(
          (call) =>
            call.path === '/api/admin/tenants/example-corp/status' &&
            call.init?.method === 'PUT' &&
            call.init.body === JSON.stringify({ status: 'suspended' }),
        ),
      ).toBe(true);
    });
  });

  it('does not show the tenant-stop menu item for a non-SuperAdmin', async () => {
    const nonSuperAdminSession = {
      user: {
        ...session.user,
        isSuperAdmin: false,
        tenants: [{ slug: 'example-corp', name: '架空制作株式会社' }],
      },
    };
    installFetch('active', nonSuperAdminSession);
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const heading = await waitRendered(() =>
      screen.getByRole('heading', {
        name: '架空制作株式会社',
      }),
    );
    expect(
      within(heading.closest('.page-header') as HTMLElement).queryByRole(
        'button',
        { name: '⋯' },
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'テナントを停止' }),
    ).not.toBeInTheDocument();
  });

  it('does not render new tenant operations when the feature flag is disabled', async () => {
    const disabledSession = {
      ...session,
      featureFlags: { webOperationMenusEnabled: false },
    };
    installFetch('active', disabledSession);
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const heading = await waitRendered(() =>
      screen.getByRole('heading', {
        name: '架空制作株式会社',
      }),
    );
    expect(
      within(heading.closest('.page-header') as HTMLElement).queryByRole(
        'button',
        { name: '⋯' },
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'テナントを停止' }),
    ).not.toBeInTheDocument();
  });

  it('does not render reactivation when the feature flag is disabled', async () => {
    const disabledSession = {
      ...session,
      featureFlags: { webOperationMenusEnabled: false },
    };
    installFetch('suspended', disabledSession);
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const heading = await waitRendered(() =>
      screen.getByRole('heading', {
        name: '架空制作株式会社',
      }),
    );
    expect(
      within(heading.closest('.page-header') as HTMLElement).queryByRole(
        'button',
        { name: '⋯' },
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'テナントを有効化' }),
    ).not.toBeInTheDocument();
  });

  it('shows reactivation only for a suspended tenant and submits active status', async () => {
    const calls = installFetch('suspended');
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const user = userEvent.setup();
    await waitRendered(() =>
      screen.getByRole('heading', { name: '架空制作株式会社' }),
    );
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'テナントを有効化' }));
    await user.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() =>
      expect(
        calls.some(
          (call) => call.init?.body === JSON.stringify({ status: 'active' }),
        ),
      ).toBe(true),
    );
  });

  it('shows the stop error and keeps the confirmation dialog open', async () => {
    installFetch('active', session, 403);
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const user = userEvent.setup();
    await waitRendered(() =>
      screen.getByRole('heading', { name: '架空制作株式会社' }),
    );
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'テナントを停止' }));
    await user.click(screen.getByRole('button', { name: '確認' }));
    const dialog = (
      await waitRendered(() =>
        screen.getByRole('heading', { name: 'テナントを停止' }),
      )
    ).closest('.dialog') as HTMLElement;
    expect(within(dialog).getByText('通信に失敗しました')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'テナントを停止' }),
    ).toBeInTheDocument();
  });

  it('reloads after stopping and offers activation instead of stopping', async () => {
    const calls = installFetch();
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const user = userEvent.setup();
    await waitRendered(() =>
      screen.getByRole('heading', { name: '架空制作株式会社' }),
    );
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'テナントを停止' }));
    await user.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() =>
      expect(
        calls.filter((call) => call.path === '/api/admin/tenants/example-corp')
          .length,
      ).toBe(2),
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('button', { name: 'テナントを有効化' }),
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'テナントを停止' }),
    ).not.toBeInTheDocument();
  });

  it('reloads after activation and offers stopping instead of activation', async () => {
    const calls = installFetch('suspended');
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);
    const user = userEvent.setup();
    await waitRendered(() =>
      screen.getByRole('heading', { name: '架空制作株式会社' }),
    );
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'テナントを有効化' }));
    await user.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() =>
      expect(
        calls.filter((call) => call.path === '/api/admin/tenants/example-corp')
          .length,
      ).toBe(2),
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('button', { name: 'テナントを停止' }),
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'テナントを有効化' }),
    ).not.toBeInTheDocument();
  });
});
