import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { waitRendered } from './testing/waitRendered';

const permissions = [
  'userManagement',
  'roleManagement',
  'deliveryChannelManagement',
];
const session = {
  user: {
    id: 'mvp-owner',
    name: '架空制作担当者',
    email: 'mvp-owner@example-corp.invalid',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: '架空制作株式会社',
        roleNames: ['編集者'],
        permissions,
        deliveryChannelIds: ['channel-a'],
        isOwner: false,
      },
      {
        slug: 'second',
        name: '架空制作株式会社 検証',
        roleNames: ['Owner'],
        permissions,
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
};
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'location',
);

const installFetch = (
  responses: Record<string, unknown>,
  calls: Array<[string, RequestInit | undefined]>,
) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://writer.example.test');
      calls.push([url.pathname, init]);
      return new Response(
        JSON.stringify(
          url.pathname === '/api/session'
            ? session
            : (responses[url.pathname] ?? { items: [], total: 0 }),
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }),
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (originalLocationDescriptor)
    Object.defineProperty(window, 'location', originalLocationDescriptor);
});

describe('tenant-scoped user screens', () => {
  it('lists the tenant roles and channels on the invitation screen and submits the selected ids', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    installFetch(
      {
        '/api/tenants/example-corp/roles': {
          items: [
            { id: 'role-editor', name: '編集者' },
            { id: 'role-owner', name: 'Owner' },
          ],
          total: 2,
        },
        '/api/tenants/example-corp/delivery-channels': {
          items: [{ id: 'channel-a', name: '架空制作配信' }],
          total: 1,
        },
        '/api/tenants/example-corp/user-invitations': {
          invitationUrl: 'https://writer.example.test/invitations/token',
        },
      },
      calls,
    );
    window.history.pushState({}, '', '/example-corp/users/new');
    render(<App />);
    const email = await waitRendered(() => screen.getByLabelText('メール'));
    await userEvent.type(email, 'member@example-corp.invalid');
    expect(
      screen.queryByRole('option', { name: '編集者' }),
    ).toBeInTheDocument();
    const role = screen.getByRole('combobox', { name: 'ロール' });
    await userEvent.selectOptions(role, 'role-editor');
    await userEvent.click(screen.getByRole('button', { name: '招待を送る' }));
    const invitation = calls.find(([path]) =>
      path.endsWith('/user-invitations'),
    );
    expect(JSON.parse(String(invitation?.[1]?.body))).toEqual({
      email: 'member@example-corp.invalid',
      roleId: 'role-editor',
      deliveryChannelIds: ['channel-a'],
    });
  });

  it('saves edited role, channels, and status from the user detail form', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    installFetch(
      {
        '/api/tenants/example-corp/users/mvp-member': {
          user: {
            id: 'mvp-member',
            email: 'member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: ['role-editor'],
            deliveryChannelIds: [],
          },
          roles: [
            {
              id: 'role-editor',
              name: '編集者',
              fixed: false,
              permissions: [],
              tenantId: 'tenant-a',
            },
            {
              id: 'role-owner',
              name: 'Owner',
              fixed: true,
              permissions: [],
              tenantId: 'tenant-a',
            },
          ],
          deliveryChannels: [
            {
              id: 'channel-a',
              name: '架空制作配信',
              tenantId: 'tenant-a',
              readerDescription: '架空制作株式会社の読者',
            },
          ],
        },
      },
      calls,
    );
    window.history.pushState({}, '', '/example-corp/users/mvp-member');
    render(<App />);
    await waitRendered(() => screen.getByText('member@example-corp.invalid'));
    await userEvent.selectOptions(
      screen.getAllByRole('combobox')[0],
      'role-owner',
    );
    await userEvent.click(screen.getByLabelText('架空制作配信'));
    await userEvent.selectOptions(
      screen.getAllByRole('combobox')[1],
      'disabled',
    );
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    const update = calls.find(
      ([path, init]) =>
        path.endsWith('/users/mvp-member') && init?.method === 'PUT',
    );
    expect(JSON.parse(String(update?.[1]?.body))).toEqual({
      roleIds: ['role-owner'],
      deliveryChannelIds: ['channel-a'],
      status: 'disabled',
    });
  });

  it('keeps the current role id when saving without changing the role select', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    installFetch(
      {
        '/api/tenants/example-corp/users/mvp-member': {
          user: {
            id: 'mvp-member',
            email: 'member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: ['role-editor'],
            deliveryChannelIds: [],
          },
          roles: [
            { id: 'role-editor', name: '編集者', fixed: false },
            { id: 'role-owner', name: 'Owner', fixed: true },
          ],
          deliveryChannels: [],
        },
      },
      calls,
    );
    window.history.pushState({}, '', '/example-corp/users/mvp-member');
    render(<App />);
    await waitRendered(() => screen.getByText('member@example-corp.invalid'));
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    const update = calls.find(
      ([path, init]) =>
        path.endsWith('/users/mvp-member') && init?.method === 'PUT',
    );
    expect(JSON.parse(String(update?.[1]?.body))).toMatchObject({
      roleIds: ['role-editor'],
    });
  });

  it('links the account button to the current tenant', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    installFetch({}, calls);
    window.history.pushState({}, '', '/second/series');
    render(<App />);
    await waitRendered(() => screen.getByText('架空制作株式会社 検証'));
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: 'https://writer.example.test/second/series',
        pathname: '/second/series',
        search: '',
        origin: 'https://writer.example.test',
      },
    });
    await userEvent.click(screen.getByText('架空制作担当者'));
    await userEvent.click(screen.getByRole('button', { name: 'アカウント' }));
    expect(window.location.href).toBe('/account?tenant=second');
  });

  it('uses the tenant in the account URL and shows all of that tenant roles', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    installFetch({}, calls);
    window.history.pushState({}, '', '/account?tenant=second');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('Owner')),
    ).toBeInTheDocument();
    expect(screen.getByText('架空制作株式会社 検証')).toBeInTheDocument();
    expect(
      within(screen.getByRole('complementary')).getByRole('link', {
        name: 'ユーザー',
      }),
    ).toHaveAttribute('href', '/second/users');
  });
});
