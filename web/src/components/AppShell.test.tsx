import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes } from '../fetchRouteStub';
import { SessionProvider } from '../lib/useSession';
import { waitRendered } from '../testing/waitRendered';
import { AppShell } from './AppShell';

const member = {
  user: {
    name: '試験 太郎',
    email: 'taro@example.test',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'acme',
        name: 'Acme Media',
        permissions: ['seriesArticleView'],
        roleNames: ['Editor'],
        isOwner: false,
      },
    ],
  },
};

function renderAt(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <SessionProvider>
        <Routes>
          <Route
            path="*"
            element={
              <AppShell>
                <p>本文</p>
              </AppShell>
            }
          />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AppShell organization name', () => {
  it('omits the organization box on a page whose URL names no organization', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({ body: member }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: true, accountSecurityEnabled: false },
      }),
    });
    const { container } = renderAt('/account/security');
    await waitRendered(() => screen.getByText('本文'));
    expect(container.querySelector('.tenant-switcher')).toHaveTextContent('');
  });

  it('shows the organization name on a page whose URL names it', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({ body: member }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: true, accountSecurityEnabled: true },
      }),
    });
    renderAt('/acme/series');
    expect(
      await waitRendered(() => screen.getByText('Acme Media')),
    ).toBeTruthy();
  });

  it('hides the organization box on a page whose URL names no organization when account security is enabled', async () => {
    installFetchRoutes({
      'GET /api/session': () => ({ body: member }),
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: false, accountSecurityEnabled: true },
      }),
    });
    const { container } = renderAt('/account');
    await waitRendered(() => screen.getByText('本文'));
    expect(container.querySelector('.tenant-switcher')).toBeNull();
  });
});
