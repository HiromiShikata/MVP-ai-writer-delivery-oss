import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const resetTokenPattern = /token=([^\s]+)/;
const invitationTokenPattern = /\/invitations\/([^\s]+)/;
const jsonHeaders = { 'Content-Type': 'application/json' };
const newFormatPrefix = 'sha256:';

// The stored form used before this change: a PBKDF2 salt and digest, as
// written by the earlier code. Old rows must still verify until they expire.
const legacyHash = async (value: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(value),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  );
  return `${Array.from(salt).join(',')}:${Array.from(new Uint8Array(bits)).join(',')}`;
};

const ownerUserId = async (database: D1Database): Promise<string> => {
  const row = await database
    .prepare('SELECT id FROM users WHERE email=?')
    .bind(initialAccounts.owner.email)
    .first<{ id: string }>();
  return String(row?.id);
};

describe('reset and invitation tokens are stored in the SHA-256 format', () => {
  it('stores a new password reset token as a prefixed SHA-256 value, and confirms it with one row lookup', async () => {
    const statements: string[] = [];
    const context = await createTestingApp({ statementLog: statements });
    await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ email: initialAccounts.owner.email }),
    });
    const token = context.mailSender.sent
      .at(-1)
      ?.text.match(resetTokenPattern)?.[1];
    const stored = await context.dependencies.database
      .prepare(
        'SELECT token_hash FROM password_resets ORDER BY rowid DESC LIMIT 1',
      )
      .first<{ token_hash: string }>();
    expect(stored?.token_hash.startsWith(newFormatPrefix)).toBe(true);
    expect(stored?.token_hash).toBe(
      `${newFormatPrefix}${await sha256Hex(String(token))}`,
    );

    statements.length = 0;
    const confirm = await context.app.request('/api/password-resets', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ token, password: 'ResetPasswordOneRow2027' }),
    });

    expect(confirm.status).toBe(204);
    const passwordResetSelects = statements.filter(
      (sql) => sql.startsWith('SELECT') && sql.includes('password_resets'),
    );
    expect(passwordResetSelects).toHaveLength(1);
    expect(passwordResetSelects[0]).toContain('token_hash=?');
  });

  it('stores a new invitation token as a prefixed SHA-256 value, and looks it up with one row', async () => {
    const statements: string[] = [];
    const context = await createTestingApp({ statementLog: statements });
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await context.dependencies.database
      .prepare(
        'SELECT id FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=?) LIMIT 1',
      )
      .bind('example-corp')
      .first<{ id: string }>();
    const invite = await context.app.request(
      '/api/tenants/example-corp/user-invitations',
      {
        method: 'POST',
        headers: { ...jsonHeaders, Cookie: ownerCookie },
        body: JSON.stringify({
          email: 'invited-token-test@example-corp.invalid',
          roleId: role?.id,
          deliveryChannelIds: [],
        }),
      },
    );
    expect(invite.status).toBe(201);
    const token = context.mailSender.sent
      .at(-1)
      ?.text.match(invitationTokenPattern)?.[1];
    const stored = await context.dependencies.database
      .prepare('SELECT token_hash FROM invitations ORDER BY rowid DESC LIMIT 1')
      .first<{ token_hash: string }>();
    expect(stored?.token_hash).toBe(
      `${newFormatPrefix}${await sha256Hex(String(token))}`,
    );

    statements.length = 0;
    const lookup = await context.app.request(`/api/invitations/${token}`);

    expect(lookup.status).toBe(200);
    const invitationSelects = statements.filter(
      (sql) => sql.startsWith('SELECT') && sql.includes('invitations'),
    );
    expect(invitationSelects).toHaveLength(1);
    expect(invitationSelects[0]).toContain('token_hash=?');
  });

  it('still confirms an unexpired, unused reset row stored in the old format', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const token = 'legacy-reset-token-for-compatibility';
    await database
      .prepare('INSERT INTO password_resets VALUES (?,?,?,0)')
      .bind(
        await legacyHash(token),
        await ownerUserId(database),
        '2099-01-01T00:00:00.000Z',
      )
      .run();

    const confirm = await context.app.request('/api/password-resets', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ token, password: 'LegacyResetPassword2027' }),
    });

    expect(confirm.status).toBe(204);
  });

  it('rejects an old-format reset row that has expired or been used', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const ownerId = await ownerUserId(database);
    const expiredToken = 'legacy-expired-reset-token';
    const usedToken = 'legacy-used-reset-token';
    await database.batch([
      database
        .prepare('INSERT INTO password_resets VALUES (?,?,?,0)')
        .bind(
          await legacyHash(expiredToken),
          ownerId,
          '2000-01-01T00:00:00.000Z',
        ),
      database
        .prepare('INSERT INTO password_resets VALUES (?,?,?,1)')
        .bind(await legacyHash(usedToken), ownerId, '2099-01-01T00:00:00.000Z'),
    ]);

    for (const token of [expiredToken, usedToken]) {
      const confirm = await context.app.request('/api/password-resets', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ token, password: 'LegacyResetPassword2027' }),
      });
      expect(confirm.status).toBe(400);
    }
  });

  it('never accepts a stored token_hash value as a token, in either format', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const legacyStored = await legacyHash('legacy-value-never-a-token');
    await database
      .prepare('INSERT INTO password_resets VALUES (?,?,?,0)')
      .bind(
        legacyStored,
        await ownerUserId(database),
        '2099-01-01T00:00:00.000Z',
      )
      .run();
    await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ email: initialAccounts.superAdmin.email }),
    });
    const newStored = await database
      .prepare(
        'SELECT token_hash FROM password_resets WHERE token_hash LIKE ? ORDER BY rowid DESC LIMIT 1',
      )
      .bind(`${newFormatPrefix}%`)
      .first<{ token_hash: string }>();

    for (const token of [legacyStored, String(newStored?.token_hash)]) {
      const confirm = await context.app.request('/api/password-resets', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ token, password: 'StoredValueReset2027' }),
      });
      expect(confirm.status).toBe(400);
    }
  });

  it('still shows and accepts an unexpired invitation stored in the old format', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const role = await database
      .prepare(
        'SELECT id FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=?) LIMIT 1',
      )
      .bind('example-corp')
      .first<{ id: string }>();
    const token = 'legacy-invitation-token-for-compatibility';
    await database
      .prepare('INSERT INTO invitations VALUES (?,?,?,?,?,?,?)')
      .bind(
        'legacy-invitation-id',
        await legacyHash(token),
        'legacy-invitee@example-corp.invalid',
        role?.id,
        '[]',
        '2099-01-01T00:00:00.000Z',
        'pending',
      )
      .run();

    const lookup = await context.app.request(`/api/invitations/${token}`);
    const acceptance = await context.app.request(
      `/api/invitations/${token}/acceptance`,
      {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          name: 'Legacy Invitee',
          password: 'FixtureInviteePassword2027!',
        }),
      },
    );

    expect(lookup.status).toBe(200);
    expect(acceptance.status).toBe(201);
  });
});

describe('the reset request entry is attempt-limited', () => {
  it('answers 429 for a password reset request over the limit, without storing a token or sending mail', async () => {
    const denyAll = { limit: async () => ({ success: false }) };
    const context = await createTestingApp({
      attemptLimiters: {
        pair: denyAll,
        ip: { limit: async () => ({ success: true }) },
      },
    });
    const database = context.dependencies.database;
    const before = await database
      .prepare('SELECT COUNT(*) AS count FROM password_resets')
      .first<{ count: number }>();
    const mailsBefore = context.mailSender.sent.length;

    const response = await context.app.request('/api/password-reset-requests', {
      method: 'POST',
      headers: { ...jsonHeaders, 'cf-connecting-ip': '203.0.113.9' },
      body: JSON.stringify({ email: initialAccounts.owner.email }),
    });

    expect(response.status).toBe(429);
    const after = await database
      .prepare('SELECT COUNT(*) AS count FROM password_resets')
      .first<{ count: number }>();
    expect(after?.count).toBe(before?.count);
    expect(context.mailSender.sent.length).toBe(mailsBefore);
  });
});

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
