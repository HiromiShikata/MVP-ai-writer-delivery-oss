import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { InvitationAcceptanceScreen, LoginScreen } from './screens/auth';
import { waitRendered } from './testing/waitRendered';

const baseUser = {
  id: 'mvp-user',
  name: '架空制作担当者',
  email: 'mvp-user@example-corp.invalid',
  tenants: [],
};
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'location',
);

function installAuthFetch(session: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      return new Response(
        JSON.stringify(path === '/api/session' ? session : {}),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }),
  );
}

function installLocation(pathname: string) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      href: `https://writer.example.test${pathname}`,
      pathname,
      search: '',
      origin: 'https://writer.example.test',
    },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (originalLocationDescriptor)
    Object.defineProperty(window, 'location', originalLocationDescriptor);
});

describe('authentication routing', () => {
  it.each([
    [false, '/account'],
    [true, '/admin/tenants'],
  ])(
    'routes a login with zero tenants to %s for SuperAdmin=%s',
    async (isSuperAdmin, expectedHref) => {
      installLocation('/login');
      installAuthFetch({ user: { ...baseUser, isSuperAdmin, tenants: [] } });
      render(<LoginScreen />);
      await userEvent.type(
        screen.getByLabelText('メールアドレス'),
        baseUser.email,
      );
      await userEvent.type(
        screen.getByLabelText('パスワード'),
        'password-for-test',
      );
      await userEvent.click(screen.getByRole('button', { name: 'ログイン' }));
      await waitRendered(() => expect(window.location.href).toBe(expectedHref));
    },
  );

  it('routes a login with a tenant to that tenant series screen', async () => {
    installLocation('/login');
    installAuthFetch({
      user: {
        ...baseUser,
        isSuperAdmin: false,
        tenants: [{ slug: 'example-corp' }],
      },
    });
    render(<LoginScreen />);
    await userEvent.type(
      screen.getByLabelText('メールアドレス'),
      baseUser.email,
    );
    await userEvent.type(
      screen.getByLabelText('パスワード'),
      'password-for-test',
    );
    await userEvent.click(screen.getByRole('button', { name: 'ログイン' }));
    await waitRendered(() =>
      expect(window.location.href).toBe('/example-corp/series'),
    );
  });

  it.each([
    [false, '/account'],
    [true, '/admin/tenants'],
  ])(
    'routes invitation acceptance with zero tenants to %s for SuperAdmin=%s',
    async (isSuperAdmin, expectedHref) => {
      installLocation('/invitations/invitation-token');
      installAuthFetch({ user: { ...baseUser, isSuperAdmin, tenants: [] } });
      render(<InvitationAcceptanceScreen />);
      await userEvent.type(screen.getByLabelText('名前'), '架空制作メンバー');
      await userEvent.type(
        screen.getByLabelText('パスワード'),
        'password-for-test',
      );
      await userEvent.click(
        screen.getByRole('button', { name: '招待を受け入れる' }),
      );
      await waitRendered(() => expect(window.location.href).toBe(expectedHref));
    },
  );

  it('routes invitation acceptance with a tenant to that tenant series screen', async () => {
    installLocation('/invitations/invitation-token');
    installAuthFetch({
      user: {
        ...baseUser,
        isSuperAdmin: false,
        tenants: [{ slug: 'example-corp' }],
      },
    });
    render(<InvitationAcceptanceScreen />);
    await userEvent.type(screen.getByLabelText('名前'), '架空制作メンバー');
    await userEvent.type(
      screen.getByLabelText('パスワード'),
      'password-for-test',
    );
    await userEvent.click(
      screen.getByRole('button', { name: '招待を受け入れる' }),
    );
    await waitRendered(() =>
      expect(window.location.href).toBe('/example-corp/series'),
    );
  });

  it('does not render protocol-relative links on the zero-tenant account screen', async () => {
    window.history.pushState({}, '', '/account');
    installAuthFetch({
      user: { ...baseUser, isSuperAdmin: false, tenants: [] },
    });
    render(<App />);
    await waitRendered(() =>
      screen.getByRole('heading', { name: 'アカウント' }),
    );
    expect(
      [...document.querySelectorAll('a')].some((anchor) =>
        anchor.getAttribute('href')?.startsWith('//'),
      ),
    ).toBe(false);
  });

  it.each([true, false])(
    'does not render protocol-relative links or an account tenant name with zero tenants for SuperAdmin=%s',
    async (isSuperAdmin) => {
      window.history.pushState(
        {},
        '',
        isSuperAdmin ? '/admin/tenants' : '/account',
      );
      installAuthFetch({
        user: { ...baseUser, isSuperAdmin, tenants: [] },
      });
      render(<App />);
      await waitRendered(() =>
        screen.getByRole('heading', {
          name: isSuperAdmin ? 'テナント' : 'アカウント',
        }),
      );
      expect(
        [...document.querySelectorAll('a')].some((anchor) =>
          anchor.getAttribute('href')?.startsWith('//'),
        ),
      ).toBe(false);
      if (!isSuperAdmin)
        expect(
          document.querySelector('.tenant-switcher'),
        ).not.toHaveTextContent('account');
    },
  );
});
