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

function installAuthFetch(session: unknown, publicSettings: unknown = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      return new Response(
        JSON.stringify(path === '/api/session' ? session : publicSettings),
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
    ['/account/security', false],
    ['/account/security', true],
    ['/example-corp/settings/security', false],
    ['/example-corp/settings/security', true],
  ] as const)(
    'redirects protected security route %s when account security is disabled and self-signup is %s',
    async (path, selfSignupEnabled) => {
      window.history.pushState({}, '', path);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const requestPath = new URL(
            String(input),
            'https://writer.example.test',
          ).pathname;
          return new Response(
            JSON.stringify(
              requestPath === '/api/session'
                ? { user: { ...baseUser, tenants: [{ slug: 'example-corp' }] } }
                : requestPath === '/api/me/totp'
                  ? {
                      enrolled: false,
                      recoveryCodeCount: 0,
                      requiredByTenantSlugs: [],
                    }
                  : requestPath === '/api/tenants/example-corp/security'
                    ? { requireTotp: false, notEnrolledCount: 0, members: [] }
                    : { selfSignupEnabled, accountSecurityEnabled: false },
            ),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }),
      );
      render(<App />);
      await waitRendered(() => expect(window.location.pathname).toBe('/login'));
    },
  );

  it.each(['/account/security', '/example-corp/settings/security'])(
    'keeps protected security route %s available when self-signup is disabled and account security is enabled',
    async (path) => {
      window.history.pushState({}, '', path);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const requestPath = new URL(
            String(input),
            'https://writer.example.test',
          ).pathname;
          const body =
            requestPath === '/api/session'
              ? { user: { ...baseUser, tenants: [{ slug: 'example-corp' }] } }
              : requestPath === '/api/me/totp'
                ? {
                    enrolled: false,
                    recoveryCodeCount: 0,
                    requiredByTenantSlugs: [],
                  }
                : requestPath === '/api/tenants/example-corp/security'
                  ? { requireTotp: false, notEnrolledCount: 0, members: [] }
                  : {
                      selfSignupEnabled: false,
                      accountSecurityEnabled: true,
                    };
          return new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }),
      );
      render(<App />);
      await waitRendered(() => expect(window.location.pathname).toBe(path));
    },
  );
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

  it.each([
    [true, false],
    [true, true],
    [false, false],
    [false, true],
  ])(
    'does not render protocol-relative links or an account tenant name with zero tenants for SuperAdmin=%s and account security=%s',
    async (isSuperAdmin, accountSecurityEnabled) => {
      window.history.pushState(
        {},
        '',
        isSuperAdmin ? '/admin/tenants' : '/account',
      );
      installAuthFetch(
        { user: { ...baseUser, isSuperAdmin, tenants: [] } },
        { selfSignupEnabled: false, accountSecurityEnabled },
      );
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
        await waitRendered(() =>
          expect(document.querySelector('.tenant-switcher')?.textContent).toBe(
            accountSecurityEnabled ? undefined : '',
          ),
        );
    },
  );
});

describe('invitation acceptance company name', () => {
  function installInvitationFetch(status: number, body: unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        return new Response(
          JSON.stringify(
            path === '/api/invitations/invitation-token' ? body : {},
          ),
          { status, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );
  }

  it('shows the name of the tenant that sent the invitation', async () => {
    installLocation('/invitations/invitation-token');
    installInvitationFetch(200, {
      email: 'invitee@example-corp.invalid',
      tenantName: '架空制作株式会社',
      roleName: 'editor',
    });
    render(<InvitationAcceptanceScreen />);
    await waitRendered(() =>
      screen.getByText('架空制作株式会社の記事配信に参加します'),
    );
  });

  it('does not show a fixed company name for an invitation from another tenant', async () => {
    installLocation('/invitations/invitation-token');
    installInvitationFetch(200, {
      email: 'invitee@example-corp.invalid',
      tenantName: 'ほかの架空制作株式会社',
      roleName: 'editor',
    });
    render(<InvitationAcceptanceScreen />);
    await waitRendered(() =>
      screen.getByText('ほかの架空制作株式会社の記事配信に参加します'),
    );
    expect(screen.queryByText(/海野制作株式会社/)).toBeNull();
  });

  it('shows the not-found message and no company name when the invitation is missing or expired', async () => {
    installLocation('/invitations/invitation-token');
    installInvitationFetch(404, {
      error: { message: '招待が見つかりません' },
    });
    render(<InvitationAcceptanceScreen />);
    await waitRendered(() => screen.getByText('招待が見つかりません'));
    expect(screen.queryByText(/記事配信に参加します/)).toBeNull();
  });
});
