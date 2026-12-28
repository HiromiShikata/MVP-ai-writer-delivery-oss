import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const resetTokenPattern = /token=([^\s]+)/;

describe('password reset ends existing sessions', () => {
  it('rejects every session that was open for the user before the reset', async () => {
    const context = await createTestingApp();
    const firstCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const secondCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialAccounts.owner.email }),
    });
    const resetMail = context.mailSender.sent.at(-1);
    const token = resetMail?.text.match(resetTokenPattern)?.[1];
    expect(token).toBeDefined();

    const reset = await context.app.request('/api/password-resets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        password: 'ResetPasswordAfterTheft2027',
      }),
    });

    expect(reset.status).toBe(204);
    const withFirst = await context.app.request('/api/session', {
      headers: { Cookie: firstCookie },
    });
    const withSecond = await context.app.request('/api/session', {
      headers: { Cookie: secondCookie },
    });
    expect(withFirst.status).toBe(401);
    expect(withSecond.status).toBe(401);
    const remaining = await context.dependencies.database
      .prepare(
        'SELECT COUNT(*) AS count FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=?',
      )
      .bind(initialAccounts.owner.email)
      .first<{ count: number }>();
    expect(remaining?.count).toBe(0);
  });

  it('keeps the account usable with the new password after the reset', async () => {
    const context = await createTestingApp();
    await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialAccounts.owner.email }),
    });
    const token = context.mailSender.sent
      .at(-1)
      ?.text.match(resetTokenPattern)?.[1];
    await context.app.request('/api/password-resets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: 'ResetPasswordAfterTheft2027' }),
    });

    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      'ResetPasswordAfterTheft2027',
    );
    expect(cookie).toContain('session=');
  });
});
