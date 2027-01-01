import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes } from '../../fetchRouteStub';
import { SessionProvider } from '../../lib/useSession';
import { waitRendered } from '../../testing/waitRendered';
import AccountScreen from './index';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AccountScreen security links', () => {
  it('lists the two-factor links together for an Owner, in one row of their own', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({
        body: {
          user: {
            name: '試験 太郎',
            email: 'taro@example.test',
            isSuperAdmin: false,
            tenants: [
              {
                slug: 'acme',
                name: 'Acme Media',
                permissions: [],
                roleNames: ['Owner'],
                isOwner: true,
              },
            ],
          },
        },
      }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: true, accountSecurityEnabled: true },
      }),
    });
    render(
      <MemoryRouter initialEntries={['/account?tenant=acme']}>
        <SessionProvider>
          <AccountScreen />
        </SessionProvider>
      </MemoryRouter>,
    );
    const personal = await waitRendered(() =>
      screen.getByRole('link', { name: '二要素認証' }),
    );
    const tenant = await waitRendered(() =>
      screen.getByRole('link', { name: 'テナントのセキュリティ設定' }),
    );
    const row = personal.closest('.account-security-links');
    expect(row).not.toBeNull();
    expect(row?.contains(tenant)).toBe(true);
  });

  it('does not render security links while account security is disabled', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({
        body: {
          user: {
            name: '試験 太郎',
            email: 'taro@example.test',
            tenants: [{ slug: 'acme', roleNames: ['Owner'], isOwner: true }],
          },
        },
      }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: true },
      }),
    });
    render(
      <MemoryRouter initialEntries={['/account?tenant=acme']}>
        <SessionProvider>
          <AccountScreen />
        </SessionProvider>
      </MemoryRouter>,
    );
    await waitRendered(() =>
      screen.getByRole('heading', { name: 'プロフィール' }),
    );
    expect(screen.queryByRole('heading', { name: 'セキュリティ' })).toBeNull();
    expect(screen.queryByRole('link', { name: '二要素認証' })).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'テナントのセキュリティ設定' }),
    ).toBeNull();
  });

  it('renders security links while self-signup is disabled when account security is enabled', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({
        body: {
          user: {
            name: '試験 太郎',
            email: 'taro@example.test',
            tenants: [{ slug: 'acme', roleNames: ['Owner'], isOwner: true }],
          },
        },
      }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: false, accountSecurityEnabled: true },
      }),
    });
    render(
      <MemoryRouter initialEntries={['/account?tenant=acme']}>
        <SessionProvider>
          <AccountScreen />
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('link', { name: '二要素認証' }),
      ),
    ).toBeTruthy();
  });
});
