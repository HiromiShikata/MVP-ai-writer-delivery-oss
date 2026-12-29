import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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
        permissions: ['userManagement'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
};

const installFetch = (roles: unknown[]) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      if (path === '/api/session')
        return new Response(JSON.stringify(session), { status: 200 });
      if (path === '/api/tenants/example-corp/roles')
        return new Response(
          JSON.stringify({ items: roles, total: roles.length }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('user invitation screen', () => {
  beforeAll(async () => {
    installFetch([
      { id: 'owner', name: 'Owner', fixed: true },
      { id: 'editor', name: '編集者', fixed: false },
      { id: 'reviewer', name: 'レビュアー', fixed: false },
    ]);
    await warmUpScreen(
      '/example-corp/users/new',
      () =>
        screen.queryByRole('option', { name: '編集者' }) !== null &&
        screen.queryByRole('combobox', { name: 'ロール' }) !== null,
    );
  });

  it.each([
    [
      'Owner followed by non-fixed roles',
      [
        { id: 'owner', name: 'Owner', fixed: true },
        { id: 'editor', name: '編集者', fixed: false },
        { id: 'reviewer', name: 'レビュアー', fixed: false },
      ],
      'editor',
    ],
  ])(
    'defaults the role select to the first non-fixed role for %s',
    async (_caseName, roles, expected) => {
      installFetch(roles);
      window.history.pushState({}, '', '/example-corp/users/new');
      render(<App />);

      await waitRendered(() => screen.getByRole('option', { name: '編集者' }));
      expect(
        await waitRendered(() =>
          screen.getByRole('combobox', { name: 'ロール' }),
        ),
      ).toHaveValue(expected);
    },
  );

  it('leaves the role unselected and shows an error when only the fixed Owner exists', async () => {
    installFetch([{ id: 'owner', name: 'Owner', fixed: true }]);
    window.history.pushState({}, '', '/example-corp/users/new');
    render(<App />);

    await waitRendered(() => screen.getByRole('option', { name: 'Owner' }));
    const role = await waitRendered(() =>
      screen.getByRole('combobox', { name: 'ロール' }),
    );
    expect(role).toHaveValue('');
    const user = await import('@testing-library/user-event').then(
      async ({ default: userEvent }) => userEvent.setup(),
    );
    await user.type(
      await waitRendered(() => screen.getByRole('textbox', { name: 'メール' })),
      'member@example.test',
    );
    await user.click(screen.getByRole('button', { name: '招待を送る' }));

    expect(
      await waitRendered(() =>
        screen.getByText('招待先のロールが見つかりません'),
      ),
    ).toBeVisible();
  });
});
