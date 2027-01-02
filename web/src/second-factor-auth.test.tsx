import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes } from './fetchRouteStub';
import { InvitationAcceptanceScreen, LoginScreen } from './screens/auth';
import { waitRendered } from './testing/waitRendered';

const user = {
  id: 'user-1',
  name: '試験 太郎',
  email: 'taro@example.test',
  isSuperAdmin: false,
  tenants: [
    {
      slug: 'acme',
      name: 'Acme',
      roleNames: ['Owner'],
      permissions: [],
      deliveryChannelIds: [],
      isOwner: true,
    },
  ],
};
const qrSvg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
const recoveryCodes = ['AAAA-BBBB-CCCC-DDDD', 'EEEE-FFFF-GGGG-HHHH'];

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

function fillPassword(email = user.email) {
  return (async () => {
    await userEvent.type(screen.getByLabelText('メールアドレス'), email);
    await userEvent.type(
      screen.getByLabelText('パスワード'),
      'password-for-test',
    );
    await userEvent.click(screen.getByRole('button', { name: 'ログイン' }));
  })();
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('login second factor', () => {
  it('asks for the authenticator code with self-signup disabled when account security is enabled', async () => {
    installLocation('/login');
    const calls = installFetchRoutes({
      'GET /api/public-settings': () => ({
        body: { selfSignupEnabled: false, accountSecurityEnabled: true },
      }),
      'POST /api/session': () => ({
        body: { mfaRequired: true, challengeToken: 'challenge-totp' },
      }),
      'POST /api/session/totp': () => ({ body: { user } }),
    });
    render(<LoginScreen />);
    await fillPassword();
    const field = await waitRendered(() => screen.getByLabelText('認証コード'));
    fireEvent.change(field, { target: { value: '123 456' } });
    await userEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() => expect(window.location.href).toBe('/acme/series'));
    expect(
      calls.find((call) => call.key === 'POST /api/session/totp')?.body,
    ).toEqual({
      challengeToken: 'challenge-totp',
      code: '123456',
    });
  });

  it('signs in with a recovery code from the second step', async () => {
    installLocation('/login');
    const calls = installFetchRoutes({
      'POST /api/session': () => ({
        body: { mfaRequired: true, challengeToken: 'challenge-recovery' },
      }),
      'POST /api/session/recovery-code': () => ({ body: { user } }),
    });
    render(<LoginScreen />);
    await fillPassword();
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '回復コードを使う' }),
      ),
    );
    await userEvent.type(
      screen.getByLabelText('回復コード'),
      recoveryCodes[0]!,
    );
    await userEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitRendered(() => expect(window.location.href).toBe('/acme/series'));
    expect(
      calls.find((call) => call.key === 'POST /api/session/recovery-code')
        ?.body,
    ).toEqual({
      challengeToken: 'challenge-recovery',
      recoveryCode: recoveryCodes[0],
    });
  });

  it.each([
    {
      status: 401,
      code: 'invalidCredentials',
      message: '認証コードが違います',
    },
    {
      status: 429,
      code: 'mfa_attempts_exceeded',
      message: '試行回数が上限を超えました',
    },
  ])(
    'shows "$message" and does not sign in for HTTP $status',
    async ({ status, code, message }) => {
      installLocation('/login');
      installFetchRoutes({
        'POST /api/session': () => ({
          body: { mfaRequired: true, challengeToken: 'challenge-bad' },
        }),
        'POST /api/session/totp': () => ({
          status,
          body: { error: { code, message } },
        }),
      });
      render(<LoginScreen />);
      await fillPassword();
      fireEvent.change(
        await waitRendered(() => screen.getByLabelText('認証コード')),
        {
          target: { value: '000000' },
        },
      );
      await userEvent.click(screen.getByRole('button', { name: '確認' }));
      expect(await waitRendered(() => screen.getByText(message))).toBeTruthy();
      expect(window.location.href).toBe('https://writer.example.test/login');
    },
  );

  it('forces enrolment for a required user, then shows the recovery codes once before signing in', async () => {
    installLocation('/login');
    const calls = installFetchRoutes({
      'POST /api/session': () => ({
        body: { enrollmentRequired: true, challengeToken: 'challenge-enroll' },
      }),
      'POST /api/session/totp/enrollment': () => ({
        body: { qrSvg, expiresAt: '2026-12-28T01:00:00.000Z' },
      }),
      'POST /api/session/totp/enrollment/confirm': () => ({
        body: { user, recoveryCodes },
      }),
    });
    render(<LoginScreen />);
    await fillPassword();
    expect(
      await waitRendered(() =>
        screen.getByRole('img', { name: '認証アプリ登録用のQRコード' }),
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: '認証アプリを登録' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: '654321' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: '登録を完了する' }),
    );
    for (const code of recoveryCodes)
      expect(await waitRendered(() => screen.getByText(code))).toBeTruthy();
    expect(window.location.href).toBe('https://writer.example.test/login');
    expect(
      calls.find(
        (call) => call.key === 'POST /api/session/totp/enrollment/confirm',
      )?.body,
    ).toEqual({ challengeToken: 'challenge-enroll', code: '654321' });
    await userEvent.click(screen.getByRole('button', { name: '次へ' }));
    await waitRendered(() => expect(window.location.href).toBe('/acme/series'));
  });

  it('says two-factor authentication is unavailable when the server has no key', async () => {
    installLocation('/login');
    installFetchRoutes({
      'POST /api/session': () => ({
        body: { enrollmentRequired: true, challengeToken: 'challenge-503' },
      }),
      'POST /api/session/totp/enrollment': () => ({
        status: 503,
        body: {
          error: {
            code: 'two_factor_unavailable',
            message: '二要素認証は現在利用できません',
          },
        },
      }),
    });
    render(<LoginScreen />);
    await fillPassword();
    expect(
      await waitRendered(() =>
        screen.getByText('二要素認証は現在利用できません'),
      ),
    ).toBeTruthy();
  });
});

describe('invitation acceptance with a required second factor', () => {
  it('shows enrolment instead of signing in when the tenant requires it', async () => {
    installLocation('/invitations/invite-token');
    installFetchRoutes({
      'POST /api/invitations/invite-token/acceptance': () => ({
        body: { enrollmentRequired: true, challengeToken: 'challenge-invite' },
      }),
      'POST /api/session/totp/enrollment': () => ({
        body: { qrSvg, expiresAt: '2026-12-28T01:00:00.000Z' },
      }),
    });
    render(<InvitationAcceptanceScreen />);
    await userEvent.type(screen.getByLabelText('名前'), '試験 太郎');
    await userEvent.type(
      screen.getByLabelText('パスワード'),
      'password-for-test',
    );
    await userEvent.click(
      screen.getByRole('button', { name: '招待を受け入れる' }),
    );
    expect(
      await waitRendered(() =>
        screen.getByRole('img', { name: '認証アプリ登録用のQRコード' }),
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('認証コード')).toBeTruthy();
  });
});
