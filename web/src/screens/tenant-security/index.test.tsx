import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes } from '../../fetchRouteStub';
import TenantSecurityScreen from './index';
import { waitRendered } from '../../testing/waitRendered';

const members = [
  {
    id: 'user-2',
    name: '山本 花子',
    email: 'hanako@example.test',
    authenticatorActive: true,
  },
  {
    id: 'user-3',
    name: '鈴木 健',
    email: 'ken@example.test',
    authenticatorActive: false,
  },
];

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

function renderScreen() {
  installLocation('/acme/settings/security');
  return render(
    <MemoryRouter initialEntries={['/acme/settings/security']}>
      <Routes>
        <Route
          path="/:slug/settings/security"
          element={<TenantSecurityScreen />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TenantSecurityScreen', () => {
  it('saves the tenant-wide second factor requirement', async () => {
    const calls = installFetchRoutes({
      'GET /api/tenants/acme/security': () => ({
        body: { requireTotp: false, notEnrolledCount: 1, members },
      }),
      'PUT /api/tenants/acme/security': (body) => ({ body }),
    });
    renderScreen();
    const checkbox = await waitRendered(() =>
      screen.getByRole('checkbox', {
        name: '全ユーザーに二要素認証を必須にする',
      }),
    );
    await userEvent.click(checkbox);
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(
      await waitRendered(() => screen.getByText('保存しました')),
    ).toBeTruthy();
    expect(
      calls.find((call) => call.key === 'PUT /api/tenants/acme/security')?.body,
    ).toEqual({
      requireTotp: true,
    });
  });

  it('lays the requirement checkbox and its text on one row', async () => {
    installFetchRoutes({
      'GET /api/tenants/acme/security': () => ({
        body: { requireTotp: false, notEnrolledCount: 1, members },
      }),
    });
    renderScreen();
    const checkbox = await waitRendered(() =>
      screen.getByRole('checkbox', {
        name: '全ユーザーに二要素認証を必須にする',
      }),
    );
    expect(checkbox.closest('.totp-requirement-toggle')).not.toBeNull();
  });

  it('lists each member with the authenticator state and the count not yet enrolled', async () => {
    installFetchRoutes({
      'GET /api/tenants/acme/security': () => ({
        body: { requireTotp: false, notEnrolledCount: 1, members },
      }),
    });
    renderScreen();
    expect(
      await waitRendered(() => screen.getByText('認証アプリ未登録 1 名')),
    ).toBeTruthy();
    const enrolledRow = (
      await waitRendered(() => screen.getByText('山本 花子'))
    ).closest('tr') as HTMLElement;
    expect(within(enrolledRow).getByText('登録済み')).toBeTruthy();
    const pendingRow = (
      await waitRendered(() => screen.getByText('鈴木 健'))
    ).closest('tr') as HTMLElement;
    expect(within(pendingRow).getByText('未登録')).toBeTruthy();
  });

  it('resets one user after confirmation', async () => {
    const calls = installFetchRoutes({
      'GET /api/tenants/acme/security': () => ({
        body: { requireTotp: true, notEnrolledCount: 1, members },
      }),
      'POST /api/tenants/acme/users/user-2/totp-reset': () => ({
        body: { reset: true },
      }),
    });
    renderScreen();
    const row = (
      await waitRendered(() => screen.getByText('山本 花子'))
    ).closest('tr') as HTMLElement;
    await userEvent.click(
      within(row).getByRole('button', { name: '二要素認証をリセット' }),
    );
    await userEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() =>
      expect(
        calls.some(
          (call) =>
            call.key === 'POST /api/tenants/acme/users/user-2/totp-reset',
        ),
      ).toBe(true),
    );
    expect(
      await waitRendered(() =>
        screen.getByText('二要素認証をリセットしました'),
      ),
    ).toBeTruthy();
  });

  it('shows forbidden for a user who is not the fixed Owner', async () => {
    installFetchRoutes({
      'GET /api/tenants/acme/security': () => ({
        status: 403,
        body: { error: { code: 'forbidden', message: '権限がありません' } },
      }),
    });
    renderScreen();
    expect(
      await waitRendered(() => screen.getByText('権限がありません')),
    ).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
