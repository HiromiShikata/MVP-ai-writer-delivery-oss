import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';

const permissions = [
  'userManagement',
  'roleManagement',
  'deliveryChannelManagement',
  'writerManagement',
  'reviewerManagement',
  'sourceMaterialManagement',
  'seriesArticleView',
  'seriesArticleEdit',
  'articleApproval',
  'deliveryScheduling',
];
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
  featureFlags: { webOperationMenusEnabled: true },
};
function installFetch(role: Record<string, unknown>, currentSession = session) {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      calls.push({ path, init });
      if (path === '/api/session')
        return new Response(JSON.stringify(currentSession), { status: 200 });
      if (path.endsWith('/roles/role-1'))
        return new Response(JSON.stringify(role), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      return new Response(JSON.stringify(role), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('role detail screen', () => {
  it('keeps the existing role name and permission count', async () => {
    installFetch({
      id: 'role-1',
      tenantId: 'tenant-1',
      name: '編集者',
      permissions: ['writerManagement'],
      fixed: false,
    });
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('編集者')),
    ).toBeInTheDocument();
    expect(screen.getByText('付与中 1 / 10 件')).toBeInTheDocument();
  });
  it('renders all permissions and updates a non-fixed permission toggle', async () => {
    const calls = installFetch({
      id: 'role-1',
      tenantId: 'tenant-1',
      name: '編集者',
      permissions: ['writerManagement'],
      fixed: false,
    });
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    const user = userEvent.setup();
    expect(
      await waitRendered(() =>
        screen.getByText(
          'ユーザー管理（招待、ロールと見られるデリバリーチャネルの割り当て、無効化）',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^(外す|付ける)$/ })).toHaveLength(10);
    const granted = screen.getByRole('button', { name: '外す', pressed: true });
    expect(granted).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getAllByRole('button', { name: '付ける' })[0]);
    const update = calls.find((call) => call.init?.method === 'PUT');
    expect(update?.init?.body).toContain('userManagement');
  });

  it('shows revoke for granted permissions and grants an ungranted permission', async () => {
    const calls = installFetch({
      id: 'role-1',
      tenantId: 'tenant-1',
      name: '編集者',
      permissions: ['writerManagement'],
      fixed: false,
    });
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    const user = userEvent.setup();

    const grantedRow = (
      await waitRendered(() =>
        screen.getByText(
          'ライター管理（ライター、ライタースタイルリファレンスアーティクル、ライタースタイルガイド）',
        ),
      )
    ).closest('tr');
    expect(grantedRow).not.toBeNull();
    const grantedToggle = within(grantedRow as HTMLElement).getByRole(
      'button',
      { name: '外す', pressed: true },
    );
    expect(grantedToggle).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(grantedRow as HTMLElement).queryByRole('button', { name: '解除' }),
    ).not.toBeInTheDocument();

    const grantButton = within(
      (
        await waitRendered(() =>
          screen.getByText(
            'ユーザー管理（招待、ロールと見られるデリバリーチャネルの割り当て、無効化）',
          ),
        )
      ).closest('tr') as HTMLElement,
    ).getByRole('button', { name: '付ける' });
    await user.click(grantButton);

    await waitRendered(() => {
      const update = calls.find((call) => call.init?.method === 'PUT');
      expect(update?.init?.body).toContain('userManagement');
    });

    await user.click(grantedToggle);
    await waitRendered(() => {
      const revoke = calls
        .filter((call) => call.init?.method === 'PUT')
        .find((call) => !String(call.init?.body).includes('writerManagement'));
      expect(revoke).toBeDefined();
    });
  });
  it('renders permissions as a two-column table with grant controls in the grant column', async () => {
    installFetch({
      id: 'role-1',
      tenantId: 'tenant-1',
      name: '編集者',
      permissions: ['writerManagement'],
      fixed: false,
    });
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);

    const table = await waitRendered(() => screen.getByRole('table'));
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['権限', '付与']);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(permissions.length + 1);
    rows.slice(1).forEach((row) => {
      const cells = within(row).getAllByRole('cell');
      expect(cells).toHaveLength(2);
      expect(
        within(cells[1]).getByRole('button', { name: /^(外す|付ける)$/ }),
      ).toBeInTheDocument();
    });
  });
  it('shows the server message when changing permissions is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session), { status: 200 });
        if (path.endsWith('/roles/role-1') && init?.method === 'PUT')
          return new Response(
            JSON.stringify({
              error: { code: 'conflict', message: '権限を変更できません' },
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        if (path.endsWith('/roles/role-1'))
          return new Response(
            JSON.stringify({
              id: 'role-1',
              tenantId: 'tenant-1',
              name: '編集者',
              permissions: [],
              fixed: false,
            }),
            { status: 200 },
          );
        return new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
        });
      }),
    );
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    const user = userEvent.setup();
    await user.click(
      (
        await waitRendered(() =>
          screen.getAllByRole('button', { name: '付ける' }),
        )
      )[0],
    );
    expect(
      await waitRendered(() => screen.getByText('権限を変更できません')),
    ).toBeInTheDocument();
  });
  it('does not render toggles for a fixed role and shows granted text', async () => {
    installFetch({
      id: 'owner',
      tenantId: 'tenant-1',
      name: 'Owner',
      permissions,
      fixed: true,
    });
    window.history.pushState({}, '', '/example-corp/roles/owner');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('Owner')),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Owner' }).parentElement,
    ).toHaveTextContent('固定');
    expect(screen.queryAllByRole('button', { name: '付与' })).toHaveLength(0);
    const table = within(await waitRendered(() => screen.getByRole('table')));
    expect(
      table.getByRole('columnheader', { name: '付与' }),
    ).toBeInTheDocument();
    const rows = table.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(10);
    rows.forEach((row) => {
      const cells = within(row).getAllByRole('cell');
      expect(cells).toHaveLength(2);
      expect(within(cells[1]).getByText('付与中')).toBeInTheDocument();
    });
  });

  it('does not render grant controls when the feature flag is disabled', async () => {
    const disabledSession = {
      ...session,
      featureFlags: { webOperationMenusEnabled: false },
    };
    installFetch(
      {
        id: 'role-1',
        tenantId: 'tenant-1',
        name: '編集者',
        permissions: ['writerManagement'],
        fixed: false,
      },
      disabledSession,
    );
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    await waitRendered(() => screen.getByText('編集者'));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^(外す|付ける)$/ })).toHaveLength(0);
  });

  it('shows the permission count when the feature flag is disabled', async () => {
    const disabledSession = {
      ...session,
      featureFlags: { webOperationMenusEnabled: false },
    };
    installFetch(
      {
        id: 'role-1',
        tenantId: 'tenant-1',
        name: '編集者',
        permissions,
        fixed: false,
      },
      disabledSession,
    );
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    await waitRendered(() => screen.getByText('編集者'));
    expect(screen.getByText('付与中 10 / 10 件')).toBeInTheDocument();
  });
});
