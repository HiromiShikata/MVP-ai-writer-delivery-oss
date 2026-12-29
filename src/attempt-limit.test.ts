import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts } from './testing/app';

class FakeAttemptLimiter {
  readonly keys: string[] = [];
  constructor(private readonly isDenied: (key: string) => boolean) {}
  async limit(options: { key: string }): Promise<{ success: boolean }> {
    this.keys.push(options.key);
    return { success: !this.isDenied(options.key) };
  }
}

const allowAll = () => false;
const clientIp = '203.0.113.7';
const jsonHeaders = {
  'Content-Type': 'application/json',
  'cf-connecting-ip': clientIp,
};

describe('attempt limit on password and token entry points', () => {
  it('answers 429 for login when the same IP and email pair is over its limit, before checking the password', async () => {
    const pair = new FakeAttemptLimiter(() => true);
    const ip = new FakeAttemptLimiter(allowAll);
    const context = await createTestingApp({
      attemptLimiters: { pair, ip },
    });
    const sessionsBefore = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM sessions')
      .first<{ count: number }>();

    const response = await context.app.request('/api/session', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: initialAccounts.owner.email,
        password: initialAccounts.owner.password,
      }),
    });

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    const sessionsAfter = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM sessions')
      .first<{ count: number }>();
    expect(sessionsAfter?.count).toBe(sessionsBefore?.count);
  });

  it('counts login attempts per IP and normalised email, not per email alone', async () => {
    const pair = new FakeAttemptLimiter(() => false);
    const ip = new FakeAttemptLimiter(allowAll);
    const context = await createTestingApp({
      attemptLimiters: { pair, ip },
    });

    await context.app.request('/api/session', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: ` ${initialAccounts.owner.email.toUpperCase()} `,
        password: 'wrong-password',
      }),
    });

    expect(pair.keys).toEqual([
      `pair:${clientIp}:${initialAccounts.owner.email.toLowerCase()}`,
    ]);
    expect(ip.keys).toEqual([`ip:${clientIp}`]);
  });

  it('does not block a different email from the same IP when only one pair is over its limit', async () => {
    const pair = new FakeAttemptLimiter((key) =>
      key.endsWith(initialAccounts.owner.email),
    );
    const ip = new FakeAttemptLimiter(allowAll);
    const context = await createTestingApp({
      attemptLimiters: { pair, ip },
    });

    const response = await context.app.request('/api/session', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: initialAccounts.superAdmin.email,
        password: initialAccounts.superAdmin.password,
      }),
    });

    expect(response.status).toBe(200);
  });

  it('answers 429 for login when the IP is over its limit, whichever email is given', async () => {
    const pair = new FakeAttemptLimiter(allowAll);
    const ip = new FakeAttemptLimiter(() => true);
    const context = await createTestingApp({
      attemptLimiters: { pair, ip },
    });

    const response = await context.app.request('/api/session', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: initialAccounts.superAdmin.email,
        password: initialAccounts.superAdmin.password,
      }),
    });

    expect(response.status).toBe(429);
  });

  it('answers 429 for password reset and does not consume the token when the IP is over its limit', async () => {
    const context = await createTestingApp();
    await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialAccounts.owner.email }),
    });
    const token = context.mailSender.sent
      .at(-1)
      ?.text.match(/token=([^\s]+)/)?.[1];
    context.dependencies.attemptLimiters = {
      ip: new FakeAttemptLimiter(() => true),
    };
    context.dependencies.attemptLimitsDisabled = false;

    const response = await context.app.request('/api/password-resets', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ token, password: 'ResetPasswordAfterLimit2027' }),
    });

    expect(response.status).toBe(429);
    const reset = await context.dependencies.database
      .prepare('SELECT used FROM password_resets')
      .first<{ used: number }>();
    expect(reset?.used).toBe(0);
  });

  it('answers 429 for invitation lookup and acceptance when the IP is over its limit', async () => {
    const ip = new FakeAttemptLimiter(() => true);
    const context = await createTestingApp({
      attemptLimiters: { ip },
    });

    const lookup = await context.app.request('/api/invitations/any-token', {
      headers: { 'cf-connecting-ip': clientIp },
    });
    const acceptance = await context.app.request(
      '/api/invitations/any-token/acceptance',
      {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          name: 'Limited',
          password: 'LimitedPassword2027',
        }),
      },
    );

    expect(lookup.status).toBe(429);
    expect(acceptance.status).toBe(429);
    expect(ip.keys).toEqual([`ip:${clientIp}`, `ip:${clientIp}`]);
  });
});

describe('attempt limit on the delivery integration token entry', () => {
  it('answers 429 for an integration request over the IP limit, before the token is checked', async () => {
    const ip = new FakeAttemptLimiter(() => true);
    const context = await createTestingApp({
      attemptLimiters: { ip },
    });

    const response = await context.app.request(
      '/api/delivery-integration/deliveries',
      {
        headers: {
          'cf-connecting-ip': clientIp,
          Authorization: 'Bearer not-a-real-token',
        },
      },
    );

    expect(response.status).toBe(429);
    expect(ip.keys).toEqual([`ip:${clientIp}`]);
  });
});

describe('a missing attempt limit binding', () => {
  it('refuses the attempt-limited entry point with 503 unless the local development setting is given', async () => {
    const context = await createTestingApp({
      attemptLimitsDisabled: false,
    });

    const response = await context.app.request('/api/session', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: initialAccounts.owner.email,
        password: initialAccounts.owner.password,
      }),
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: 'attempt_limit_unavailable' },
    });
    const reports = await context.dependencies.database
      .prepare('SELECT source, summary FROM operator_error_reports')
      .all<{ source: string; summary: string }>();
    expect(reports.results).toEqual([
      {
        source: 'http-request',
        summary: 'Attempt limit binding is not configured',
      },
    ]);
  });
});
