import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes } from '../../fetchRouteStub';
import AccountSecurityScreen from './index';
import { waitRendered } from '../../testing/waitRendered';

const recoveryCodes = ['AAAA-BBBB-CCCC-DDDD', 'EEEE-FFFF-GGGG-HHHH'];
const enrolled = {
  enrolled: true,
  recoveryCodeCount: 7,
  requiredByTenantSlugs: [],
};
const unenrolled = {
  enrolled: false,
  recoveryCodeCount: 0,
  requiredByTenantSlugs: [],
};

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/account/security']}>
      <Routes>
        <Route path="/account/security" element={<AccountSecurityScreen />} />
        <Route path="/login" element={<p>ログイン画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AccountSecurityScreen status', () => {
  it('shows the remaining recovery code count for an enrolled user', async () => {
    installFetchRoutes({ 'GET /api/me/totp': () => ({ body: enrolled }) });
    renderScreen();
    expect(
      await waitRendered(() => screen.getByText('回復コードの残り 7 件')),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '二要素認証を解除' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '回復コードを再発行' }),
    ).toBeTruthy();
  });

  it('places the setup button in its own action row, apart from the status', async () => {
    installFetchRoutes({ 'GET /api/me/totp': () => ({ body: unenrolled }) });
    renderScreen();
    const setup = await waitRendered(() =>
      screen.getByRole('button', { name: '認証アプリを設定' }),
    );
    expect(setup.closest('.recovery-codes-actions')).not.toBeNull();
  });

  it('offers setup for an unenrolled user', async () => {
    installFetchRoutes({ 'GET /api/me/totp': () => ({ body: unenrolled }) });
    renderScreen();
    expect(
      await waitRendered(() =>
        screen.getByRole('button', { name: '認証アプリを設定' }),
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: '二要素認証を解除' }),
    ).toBeNull();
  });

  it('blocks turning off when a tenant requires the second factor', async () => {
    installFetchRoutes({
      'GET /api/me/totp': () => ({
        body: { ...enrolled, requiredByTenantSlugs: ['acme'] },
      }),
    });
    renderScreen();
    expect(
      await waitRendered(() =>
        screen.getByText('所属テナントで二要素認証が必須です'),
      ),
    ).toBeTruthy();
    const off = screen.getByRole('button', {
      name: '二要素認証を解除',
    }) as HTMLButtonElement;
    expect(off.disabled).toBe(true);
  });

  it('says two-factor authentication cannot be used now when the server has no key', async () => {
    installFetchRoutes({
      'GET /api/me/totp': () => ({
        status: 503,
        body: {
          error: {
            code: 'two_factor_unavailable',
            message: '二要素認証は現在利用できません',
          },
        },
      }),
    });
    renderScreen();
    expect(
      await waitRendered(() =>
        screen.getByText('二要素認証は現在利用できません'),
      ),
    ).toBeTruthy();
  });
});

describe('AccountSecurityScreen actions', () => {
  it('enrols with the QR code, then shows the recovery codes once', async () => {
    const calls = installFetchRoutes({
      'GET /api/me/totp': () => ({ body: unenrolled }),
      'POST /api/me/totp/enrollment': () => ({
        body: {
          qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          expiresAt: '2026-12-28T01:00:00.000Z',
        },
      }),
      'POST /api/me/totp/enrollment/confirm': () => ({
        body: { enrolled: true, recoveryCodes },
      }),
    });
    renderScreen();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '認証アプリを設定' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('現在のパスワード'),
      'password-for-test',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'QRコードを表示' }),
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('img', { name: '認証アプリ登録用のQRコード' }),
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: '654321' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: '登録を完了する' }),
    );
    for (const code of recoveryCodes)
      expect(await waitRendered(() => screen.getByText(code))).toBeTruthy();
    expect(screen.getByText(/一度だけ表示/)).toBeTruthy();
    expect(
      calls.find((call) => call.key === 'POST /api/me/totp/enrollment')?.body,
    ).toEqual({
      currentPassword: 'password-for-test',
    });
    expect(
      calls.find((call) => call.key === 'POST /api/me/totp/enrollment/confirm')
        ?.body,
    ).toEqual({
      code: '654321',
    });
  });

  it('keeps the factor shown as set up while the recovery codes of a new enrolment are displayed', async () => {
    installFetchRoutes({
      'GET /api/me/totp': () => ({ body: unenrolled }),
      'POST /api/me/totp/enrollment': () => ({
        body: {
          qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          expiresAt: '2026-12-28T01:00:00.000Z',
        },
      }),
      'POST /api/me/totp/enrollment/confirm': () => ({
        body: { enrolled: true, recoveryCodes },
      }),
    });
    renderScreen();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '認証アプリを設定' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('現在のパスワード'),
      'password-for-test',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'QRコードを表示' }),
    );
    fireEvent.change(
      await waitRendered(() => screen.getByLabelText('認証コード')),
      { target: { value: '654321' } },
    );
    await userEvent.click(
      screen.getByRole('button', { name: '登録を完了する' }),
    );
    expect(
      await waitRendered(() => screen.getByText(recoveryCodes[0])),
    ).toBeTruthy();
    expect(screen.getByText('設定済み')).toBeTruthy();
    expect(screen.queryByText('未設定')).toBeNull();
    expect(screen.getByText('回復コードの残り 2 件')).toBeTruthy();
  });

  it('reissues recovery codes with the password and a current code', async () => {
    const calls = installFetchRoutes({
      'GET /api/me/totp': () => ({ body: enrolled }),
      'POST /api/me/totp/recovery-codes': () => ({ body: { recoveryCodes } }),
    });
    renderScreen();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '回復コードを再発行' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('現在のパスワード'),
      'password-for-test',
    );
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: '111222' },
    });
    await userEvent.click(screen.getByRole('button', { name: '再発行する' }));
    expect(
      await waitRendered(() => screen.getByText(recoveryCodes[0]!)),
    ).toBeTruthy();
    expect(
      calls.find((call) => call.key === 'POST /api/me/totp/recovery-codes')
        ?.body,
    ).toEqual({
      currentPassword: 'password-for-test',
      code: '111222',
    });
  });

  it('turns the second factor off and leaves to sign-in', async () => {
    const calls = installFetchRoutes({
      'GET /api/me/totp': () => ({ body: enrolled }),
      'DELETE /api/me/totp': () => ({ status: 204 }),
    });
    renderScreen();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '二要素認証を解除' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('現在のパスワード'),
      'password-for-test',
    );
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: '111222' },
    });
    await userEvent.click(screen.getByRole('button', { name: '解除する' }));
    await waitRendered(() =>
      expect(calls.some((call) => call.key === 'DELETE /api/me/totp')).toBe(
        true,
      ),
    );
    expect(
      calls.find((call) => call.key === 'DELETE /api/me/totp')?.body,
    ).toEqual({
      currentPassword: 'password-for-test',
      code: '111222',
    });
    expect(
      await waitRendered(() => screen.getByText('ログイン画面')),
    ).toBeTruthy();
  });

  it('shows the reauthentication error without changing the state', async () => {
    installFetchRoutes({
      'GET /api/me/totp': () => ({ body: enrolled }),
      'POST /api/me/totp/recovery-codes': () => ({
        status: 403,
        body: {
          error: {
            code: 'reauthentication_required',
            message: '再認証が必要です',
          },
        },
      }),
    });
    renderScreen();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '回復コードを再発行' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('現在のパスワード'),
      'wrong-password',
    );
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: '111222' },
    });
    await userEvent.click(screen.getByRole('button', { name: '再発行する' }));
    expect(
      await waitRendered(() => screen.getByText('再認証が必要です')),
    ).toBeTruthy();
  });
});
