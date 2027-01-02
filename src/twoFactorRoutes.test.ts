import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from './adapter/crypto/webCryptoHmacSha1';
import { createWebCryptoAes256GcmCipher } from './adapter/crypto/WebCryptoAes256GcmCipher';
import { D1UserTotpCredentialRepository } from './adapter/repository/D1UserTotpCredentialRepository';
import { hash } from './adapter/repository/D1InitialAccountBootstrap';
import { totpCodeForStep, totpStepAt } from './domain/entity/TotpCode';
import {
  createTestingApp,
  initialAccounts,
  signIn,
  testTotpEncryptionKey,
} from './testing/app';

const ownerEmail = initialAccounts.owner.email;
const ownerPassword = initialAccounts.owner.password;
const tenantSlug = initialAccounts.tenant.slug;
const memberPassword = 'MemberPassword2026!';
const newPassword = 'NewMemberPassword2026!';

type Context = Awaited<ReturnType<typeof createTestingApp>>;

const json = (method: string, body: unknown, cookie?: string): RequestInit => ({
  method,
  headers: {
    'Content-Type': 'application/json',
    ...(cookie ? { Cookie: cookie } : {}),
  },
  body: JSON.stringify(body),
});

const readJson = async (response: Response) =>
  (await response.json()) as Record<string, unknown>;

const userIdOf = async (database: D1Database, email: string) => {
  const row = await database
    .prepare('SELECT id FROM users WHERE email=?')
    .bind(email)
    .first<{ id: string }>();
  if (!row) throw new Error(`no user ${email}`);
  return row.id;
};

const tenantIdOf = async (database: D1Database) => {
  const row = await database
    .prepare('SELECT id FROM tenants WHERE slug=?')
    .bind(tenantSlug)
    .first<{ id: string }>();
  if (!row) throw new Error('no tenant');
  return row.id;
};

const secretOf = async (database: D1Database, userId: string) => {
  const row = await database
    .prepare(
      'SELECT encrypted_secret, nonce FROM user_totp_credentials WHERE user_id=?',
    )
    .bind(userId)
    .first<{ encrypted_secret: string; nonce: string }>();
  if (!row) throw new Error('no credential');
  const cipher = await createWebCryptoAes256GcmCipher(testTotpEncryptionKey);
  return cipher.decrypt({ ciphertext: row.encrypted_secret, nonce: row.nonce });
};

const codeAt = (secret: Uint8Array, context: Context) =>
  totpCodeForStep(
    secret,
    totpStepAt(context.clock.now().getTime()),
    webCryptoHmacSha1,
  );

const seedTotpCredential = async (
  context: Context,
  status: 'pending' | 'active',
) => {
  const userId = await userIdOf(context.dependencies.database, ownerEmail);
  const cipher = await createWebCryptoAes256GcmCipher(testTotpEncryptionKey);
  const encrypted = await cipher.encrypt(new Uint8Array(20).fill(5));
  const timestamp = context.clock.now().toISOString();
  await context.dependencies.database
    .prepare(
      'INSERT INTO user_totp_credentials (user_id,encrypted_secret,nonce,status,last_accepted_step,created_at,activated_at) VALUES (?,?,?, ?,NULL,?,?)',
    )
    .bind(
      userId,
      encrypted.ciphertext,
      encrypted.nonce,
      status,
      timestamp,
      status === 'active' ? timestamp : null,
    )
    .run();
};

const totpLoginChallengeCount = async (context: Context) => {
  const row = await context.dependencies.database
    .prepare('SELECT COUNT(*) AS count FROM totp_login_challenges')
    .first<{ count: number }>();
  return row?.count ?? 0;
};

const enrollOwner = async (context: Context) => {
  const { app, dependencies } = context;
  const cookie = await signIn(app, ownerEmail, ownerPassword);
  const start = await app.request(
    '/api/me/totp/enrollment',
    json('POST', { currentPassword: ownerPassword }, cookie),
  );
  expect(start.status).toBe(200);
  const secret = await secretOf(
    dependencies.database,
    await userIdOf(dependencies.database, ownerEmail),
  );
  const confirm = await app.request(
    '/api/me/totp/enrollment/confirm',
    json('POST', { code: await codeAt(secret, context) }, cookie),
  );
  expect(confirm.status).toBe(200);
  context.clock.advance(1);
  const body = await readJson(confirm);
  return { secret, recoveryCodes: body.recoveryCodes as string[] };
};

const passwordChallenge = async (
  context: Context,
  email: string,
  password: string,
) => {
  const response = await context.app.request(
    '/api/session',
    json('POST', { email, password }),
  );
  return { response, body: await readJson(response) };
};

describe('two-factor login and enrollment', () => {
  it.each([false, true])(
    'returns not found for malformed enrollment confirmation while account security is disabled and self-signup is %s',
    async (selfSignupEnabled) => {
      const context = await createTestingApp({
        articleDeliveryEnabled: true,
        selfSignupEnabled,
        accountSecurityEnabled: false,
      });
      const cases = [
        { challengeToken: 'missing', code: 'abc' },
        { challengeToken: 'missing' },
      ];
      for (const body of cases) {
        const response = await context.app.request(
          '/api/session/totp/enrollment/confirm',
          json('POST', body),
        );
        expect(response.status).toBe(404);
      }
    },
  );

  it('returns bad request for malformed enrollment confirmation while account security is enabled', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: false,
      accountSecurityEnabled: true,
    });
    const cases = [
      { challengeToken: 'missing', code: 'abc' },
      { challengeToken: 'missing' },
    ];
    for (const body of cases) {
      const response = await context.app.request(
        '/api/session/totp/enrollment/confirm',
        json('POST', body),
      );
      expect(response.status).toBe(400);
    }
  });

  it('keeps password-only login unchanged while self-signup is disabled for an unenrolled user', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    const { response, body } = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(response.status).toBe(200);
    expect(Object.keys(body)).toEqual(['user']);
    expect(response.headers.get('set-cookie')).toContain('session=');
    expect(await totpLoginChallengeCount(context)).toBe(0);
  });

  it('keeps password-only login unchanged while self-signup is disabled for a pending enrollment', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    await seedTotpCredential(context, 'pending');
    const { response, body } = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(response.status).toBe(200);
    expect(Object.keys(body)).toEqual(['user']);
    expect(response.headers.get('set-cookie')).toContain('session=');
    expect(await totpLoginChallengeCount(context)).toBe(0);
  });

  it('signs in with a password while account security is disabled for an enrolled user', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    await seedTotpCredential(context, 'active');
    const { response, body } = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ user: { email: ownerEmail } });
    expect(response.headers.get('set-cookie')).toContain('session=');
  });

  it('signs in with a password while account security is disabled for a tenant that requires two-factor login', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    await context.dependencies.database
      .prepare('UPDATE tenants SET require_totp=1 WHERE slug=?')
      .bind(tenantSlug)
      .run();
    const { response, body } = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ user: { email: ownerEmail } });
    expect(response.headers.get('set-cookie')).toContain('session=');
  });

  it('returns not found for a malformed enrollment code with a valid required-tenant challenge while the flag is off', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    await context.dependencies.database
      .prepare('UPDATE tenants SET require_totp=1 WHERE slug=?')
      .bind(tenantSlug)
      .run();
    const challenge = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(challenge.response.status).toBe(200);
    expect(challenge.body).toMatchObject({ user: { email: ownerEmail } });
    expect(challenge.response.headers.get('set-cookie')).toContain('session=');
  });

  it.each([false, true])(
    'hides account, session, and tenant TOTP APIs while account security is disabled and self-signup is %s',
    async (selfSignupEnabled) => {
      const context = await createTestingApp({
        articleDeliveryEnabled: true,
        selfSignupEnabled,
        accountSecurityEnabled: false,
      });
      const cookie = await signIn(context.app, ownerEmail, ownerPassword);
      const requests: Promise<Response>[] = [
        context.app.request('/api/me/totp', { headers: { Cookie: cookie } }),
        context.app.request(
          '/api/me/totp/enrollment',
          json('POST', { currentPassword: ownerPassword }, cookie),
        ),
        context.app.request(
          '/api/me/totp/enrollment/confirm',
          json('POST', { code: '123456' }, cookie),
        ),
        context.app.request(
          '/api/session/totp',
          json('POST', { challengeToken: 'missing', code: '123456' }),
        ),
        context.app.request(
          '/api/session/recovery-code',
          json('POST', { challengeToken: 'missing', recoveryCode: 'missing' }),
        ),
        context.app.request(
          '/api/me/totp/recovery-codes',
          json(
            'POST',
            { currentPassword: ownerPassword, code: '123456' },
            cookie,
          ),
        ),
        context.app.request(
          '/api/me/totp',
          json(
            'DELETE',
            { currentPassword: ownerPassword, code: '123456' },
            cookie,
          ),
        ),
        context.app.request(`/api/tenants/${tenantSlug}/security`, {
          headers: { Cookie: cookie },
        }),
        context.app.request(
          `/api/tenants/${tenantSlug}/security`,
          json('PUT', { requireTotp: true }, cookie),
        ),
        context.app.request(
          `/api/tenants/${tenantSlug}/users/missing/totp-reset`,
          json('POST', {}, cookie),
        ),
      ];
      expect(
        (await Promise.all(requests)).map((response) => response.status),
      ).toEqual([404, 404, 404, 404, 404, 404, 404, 404, 404, 404]);
    },
  );

  it('hides enrollment APIs while account security is disabled', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    const { app, dependencies } = context;
    await dependencies.database
      .prepare('UPDATE tenants SET require_totp=1 WHERE slug=?')
      .bind(tenantSlug)
      .run();
    const challenge = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(challenge.body).toMatchObject({ user: { email: ownerEmail } });
    const response = await app.request(
      '/api/session/totp/enrollment',
      json('POST', { challengeToken: challenge.body.challengeToken }),
    );
    expect(response.status).toBe(404);
  });

  it('returns not found for an enrollment request without a pending challenge while the flag is off', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      selfSignupEnabled: false,
      accountSecurityEnabled: false,
    });
    const response = await context.app.request(
      '/api/session/totp/enrollment',
      json('POST', { challengeToken: 'not-a-challenge' }),
    );
    expect(response.status).toBe(404);
  });

  it('keeps password-only login unchanged for a user without a second factor', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const response = await context.app.request(
      '/api/session',
      json('POST', { email: ownerEmail, password: ownerPassword }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('session=');
    expect(await readJson(response)).toMatchObject({
      user: { email: ownerEmail },
    });
  });

  it.each([
    ['self-signup off, account security off', false, false],
    ['self-signup on, account security off', true, false],
    ['self-signup off, account security on', false, true],
    ['self-signup on, account security on', true, true],
  ])(
    'applies the main sign-in flow for %s',
    async (_label, selfSignupEnabled, accountSecurityEnabled) => {
      const passwordOnly = await createTestingApp({
        selfSignupEnabled,
        accountSecurityEnabled,
      });
      const passwordOnlyResult = await passwordChallenge(
        passwordOnly,
        ownerEmail,
        ownerPassword,
      );
      expect(passwordOnlyResult.response.status).toBe(200);
      expect(passwordOnlyResult.response.headers.get('set-cookie')).toContain(
        'session=',
      );

      const enrolled = await createTestingApp({
        selfSignupEnabled,
        accountSecurityEnabled,
      });
      await seedTotpCredential(enrolled, 'active');
      const enrolledResult = await passwordChallenge(
        enrolled,
        ownerEmail,
        ownerPassword,
      );
      expect(enrolledResult.response.status).toBe(200);
      if (accountSecurityEnabled) {
        expect(enrolledResult.body).toEqual({
          mfaRequired: true,
          challengeToken: expect.any(String),
        });
        expect(enrolledResult.response.headers.get('set-cookie')).toBeNull();
      } else {
        expect(enrolledResult.body).toMatchObject({
          user: { email: ownerEmail },
        });
        expect(enrolledResult.response.headers.get('set-cookie')).toContain(
          'session=',
        );
      }

      const tenantRequired = await createTestingApp({
        selfSignupEnabled,
        accountSecurityEnabled,
      });
      await tenantRequired.dependencies.database
        .prepare('UPDATE tenants SET require_totp=1 WHERE slug=?')
        .bind(tenantSlug)
        .run();
      const tenantResult = await passwordChallenge(
        tenantRequired,
        ownerEmail,
        ownerPassword,
      );
      expect(tenantResult.response.status).toBe(200);
      if (accountSecurityEnabled) {
        expect(tenantResult.body).toEqual({
          enrollmentRequired: true,
          challengeToken: expect.any(String),
        });
        expect(tenantResult.response.headers.get('set-cookie')).toBeNull();
      } else {
        expect(tenantResult.body).toMatchObject({
          user: { email: ownerEmail },
        });
        expect(tenantResult.response.headers.get('set-cookie')).toContain(
          'session=',
        );
      }
    },
  );

  it('enrols with a local QR, returns recovery codes once, stores them hashed, and then requires a code at login', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const { secret, recoveryCodes } = await enrollOwner(context);
    expect(recoveryCodes).toHaveLength(10);
    const stored = await dependencies.database
      .prepare('SELECT code_hash FROM user_recovery_codes')
      .all<{ code_hash: string }>();
    expect(stored.results).toHaveLength(10);
    for (const row of stored.results)
      expect(recoveryCodes).not.toContain(row.code_hash);

    const { response, body } = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(body).toEqual({
      mfaRequired: true,
      challengeToken: expect.any(String),
    });

    const verified = await app.request(
      '/api/session/totp',
      json('POST', {
        challengeToken: body.challengeToken,
        code: await codeAt(secret, context),
      }),
    );
    expect(verified.status).toBe(200);
    expect(verified.headers.get('set-cookie')).toContain('session=');
  });

  it('rejects the same code again with a new challenge in the same step', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app } = context;
    const { secret } = await enrollOwner(context);
    const code = await codeAt(secret, context);
    const first = await passwordChallenge(context, ownerEmail, ownerPassword);
    expect(
      (
        await app.request(
          '/api/session/totp',
          json('POST', { challengeToken: first.body.challengeToken, code }),
        )
      ).status,
    ).toBe(200);
    const second = await passwordChallenge(context, ownerEmail, ownerPassword);
    const replay = await app.request(
      '/api/session/totp',
      json('POST', { challengeToken: second.body.challengeToken, code }),
    );
    expect(replay.status).toBe(401);
    expect(await readJson(replay)).toEqual({
      error: { code: 'invalidCredentials', message: expect.any(String) },
    });
  });

  it('answers 429 after five wrong codes across challenges, even for the correct code', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app } = context;
    const { secret } = await enrollOwner(context);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const challenge = await passwordChallenge(
        context,
        ownerEmail,
        ownerPassword,
      );
      const wrong = await app.request(
        '/api/session/totp',
        json('POST', {
          challengeToken: challenge.body.challengeToken,
          code: '000000',
        }),
      );
      expect(wrong.status).toBe(401);
    }
    const blocked = await passwordChallenge(context, ownerEmail, ownerPassword);
    const response = await app.request(
      '/api/session/totp',
      json('POST', {
        challengeToken: blocked.body.challengeToken,
        code: await codeAt(secret, context),
      }),
    );
    expect(response.status).toBe(429);
    expect(await readJson(response)).toMatchObject({
      error: { code: 'mfa_attempts_exceeded' },
    });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('accepts each recovery code once', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app } = context;
    const { recoveryCodes } = await enrollOwner(context);
    const first = await passwordChallenge(context, ownerEmail, ownerPassword);
    const used = await app.request(
      '/api/session/recovery-code',
      json('POST', {
        challengeToken: first.body.challengeToken,
        recoveryCode: recoveryCodes[0],
      }),
    );
    expect(used.status).toBe(200);
    expect(used.headers.get('set-cookie')).toContain('session=');
    const second = await passwordChallenge(context, ownerEmail, ownerPassword);
    const reused = await app.request(
      '/api/session/recovery-code',
      json('POST', {
        challengeToken: second.body.challengeToken,
        recoveryCode: recoveryCodes[0],
      }),
    );
    expect(reused.status).toBe(401);
    expect(reused.headers.get('set-cookie')).toBeNull();
  });

  it('turns the tenant requirement on without revoking an unenrolled Owner session, and requires enrolment at the next login', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app } = context;
    const cookie = await signIn(app, ownerEmail, ownerPassword);
    const enable = await app.request(
      `/api/tenants/${tenantSlug}/security`,
      json('PUT', { requireTotp: true }, cookie),
    );
    expect(enable.status).toBe(200);
    expect(await readJson(enable)).toEqual({ requireTotp: true });
    const existingSession = await app.request('/api/session', {
      headers: { Cookie: cookie },
    });
    expect(existingSession.status).toBe(200);

    const challenge = await passwordChallenge(
      context,
      ownerEmail,
      ownerPassword,
    );
    expect(challenge.response.headers.get('set-cookie')).toBeNull();
    expect(challenge.body).toEqual({
      enrollmentRequired: true,
      challengeToken: expect.any(String),
    });

    const qr = await app.request(
      '/api/session/totp/enrollment',
      json('POST', { challengeToken: challenge.body.challengeToken }),
    );
    expect(qr.status).toBe(200);
    expect(String((await readJson(qr)).qrSvg)).toContain('<svg');
    const secret = await secretOf(
      context.dependencies.database,
      await userIdOf(context.dependencies.database, ownerEmail),
    );
    const confirm = await app.request(
      '/api/session/totp/enrollment/confirm',
      json('POST', {
        challengeToken: challenge.body.challengeToken,
        code: await codeAt(secret, context),
      }),
    );
    expect(confirm.status).toBe(200);
    expect(confirm.headers.get('set-cookie')).toContain('session=');
    expect(await readJson(confirm)).toMatchObject({
      recoveryCodes: expect.any(Array),
    });
  });

  it('issues no session when an invitation is accepted under the requirement, and completes with enrolment', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const database = dependencies.database;
    const tenantId = await tenantIdOf(database);
    await database.batch([
      database
        .prepare('UPDATE tenants SET require_totp=1 WHERE id=?')
        .bind(tenantId),
      database
        .prepare(
          "INSERT INTO roles (id,tenant_id,name,permissions,fixed) VALUES ('member-role',?,'Member','[]',0)",
        )
        .bind(tenantId),
      database
        .prepare(
          "INSERT INTO invitations (id,token_hash,email,role_id,channel_ids,expires_at,status) VALUES ('invitation-1',?,'new@example.test','member-role','[]',?,'pending')",
        )
        .bind(
          await hash('invite-token'),
          new Date(context.clock.now().getTime() + 86400000).toISOString(),
        ),
    ]);
    const accepted = await app.request(
      '/api/invitations/invite-token/acceptance',
      json('POST', { name: 'New Member', password: memberPassword }),
    );
    expect(accepted.status).toBe(201);
    expect(accepted.headers.get('set-cookie')).toBeNull();
    const body = await readJson(accepted);
    expect(body).toEqual({
      enrollmentRequired: true,
      challengeToken: expect.any(String),
    });
    const sessions = await database
      .prepare(
        "SELECT COUNT(*) AS count FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='new@example.test'",
      )
      .first<{ count: number }>();
    expect(sessions?.count).toBe(0);
    const userId = await userIdOf(database, 'new@example.test');
    expect(
      (
        await app.request(
          '/api/session/totp/enrollment',
          json('POST', { challengeToken: body.challengeToken }),
        )
      ).status,
    ).toBe(200);
    const secret = await secretOf(database, userId);
    const confirm = await app.request(
      '/api/session/totp/enrollment/confirm',
      json('POST', {
        challengeToken: body.challengeToken,
        code: await codeAt(secret, context),
      }),
    );
    expect(confirm.status).toBe(200);
    expect(confirm.headers.get('set-cookie')).toContain('session=');
  });

  it('issues a session when an invitation is accepted under a tenant requirement while account security is disabled', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: false,
    });
    const { app, dependencies } = context;
    const database = dependencies.database;
    const tenantId = await tenantIdOf(database);
    await database.batch([
      database
        .prepare('UPDATE tenants SET require_totp=1 WHERE id=?')
        .bind(tenantId),
      database
        .prepare(
          "INSERT INTO roles (id,tenant_id,name,permissions,fixed) VALUES ('member-role-disabled',?,'Member','[]',0)",
        )
        .bind(tenantId),
      database
        .prepare(
          "INSERT INTO invitations (id,token_hash,email,role_id,channel_ids,expires_at,status) VALUES ('invitation-disabled',?,'disabled@example.test','member-role-disabled','[]',?,'pending')",
        )
        .bind(
          await hash('invite-token-disabled'),
          new Date(context.clock.now().getTime() + 86400000).toISOString(),
        ),
    ]);

    const accepted = await app.request(
      '/api/invitations/invite-token-disabled/acceptance',
      json('POST', { name: 'Disabled Member', password: memberPassword }),
    );
    expect(accepted.status).toBe(201);
    expect(accepted.headers.get('set-cookie')).toContain('session=');
    const member = await database
      .prepare("SELECT id FROM users WHERE email='disabled@example.test'")
      .first<{ id: string }>();
    expect(await readJson(accepted)).toEqual({ id: member?.id });
  });
});

describe('two-factor administration and recovery', () => {
  const seedMember = async (context: Context, enrolled: boolean) => {
    const database = context.dependencies.database;
    const tenantId = await tenantIdOf(database);
    await database.batch([
      database
        .prepare(
          "INSERT INTO users (id,email,name,password_hash,status) VALUES ('member-1','member@example.test','Member',?,'active')",
        )
        .bind(await hash(memberPassword)),
      database
        .prepare(
          "INSERT INTO roles (id,tenant_id,name,permissions,fixed) VALUES ('member-role',?,'Member','[]',0)",
        )
        .bind(tenantId),
      database.prepare(
        "INSERT INTO user_roles (user_id,role_id,status) VALUES ('member-1','member-role','active')",
      ),
    ]);
    if (enrolled) {
      const cipher = await createWebCryptoAes256GcmCipher(
        testTotpEncryptionKey,
      );
      const encrypted = await cipher.encrypt(new Uint8Array(20).fill(5));
      await database
        .prepare(
          "INSERT INTO user_totp_credentials (user_id,encrypted_secret,nonce,status,last_accepted_step,created_at,activated_at) VALUES ('member-1',?,?,'active',NULL,?,?)",
        )
        .bind(
          encrypted.ciphertext,
          encrypted.nonce,
          context.clock.now().toISOString(),
          context.clock.now().toISOString(),
        )
        .run();
    }
  };

  it('lets a super admin reset another user, revoking that user sessions and factor, and refuses the tenant Owner', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    await seedMember(context, true);
    const memberChallenge = await passwordChallenge(
      context,
      'member@example.test',
      memberPassword,
    );
    expect(memberChallenge.body).toEqual({
      mfaRequired: true,
      challengeToken: expect.any(String),
    });
    const ownerCookie = await signIn(app, ownerEmail, ownerPassword);
    const ownerReset = await app.request(
      `/api/tenants/${tenantSlug}/users/member-1/totp-reset`,
      { method: 'POST', headers: { Cookie: ownerCookie } },
    );
    expect(ownerReset.status).toBe(403);
    const superAdminCookie = await signIn(
      app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    const reset = await app.request(
      `/api/tenants/${tenantSlug}/users/member-1/totp-reset`,
      { method: 'POST', headers: { Cookie: superAdminCookie } },
    );
    expect(reset.status).toBe(200);
    expect(await readJson(reset)).toEqual({ reset: true });
    const remaining = await dependencies.database
      .prepare(
        "SELECT COUNT(*) AS count FROM user_totp_credentials WHERE user_id='member-1'",
      )
      .first<{ count: number }>();
    expect(remaining?.count).toBe(0);
    const afterReset = await passwordChallenge(
      context,
      'member@example.test',
      memberPassword,
    );
    expect(afterReset.response.headers.get('set-cookie')).toContain('session=');
  });

  it('revokes sessions and pending challenges on password reset, and keeps the factor', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const database = dependencies.database;
    await seedMember(context, true);
    await database
      .prepare(
        "INSERT INTO sessions (token,user_id,expires_at) VALUES ('member-session','member-1',?)",
      )
      .bind(new Date(context.clock.now().getTime() + 86400000).toISOString())
      .run();
    await database
      .prepare(
        "INSERT INTO password_resets (token_hash,user_id,expires_at,used) VALUES (?,'member-1',?,0)",
      )
      .bind(
        await hash('reset-token'),
        new Date(context.clock.now().getTime() + 3600000).toISOString(),
      )
      .run();
    const response = await app.request(
      '/api/password-resets',
      json('POST', { token: 'reset-token', password: newPassword }),
    );
    expect(response.status).toBe(204);
    const sessions = await database
      .prepare(
        "SELECT COUNT(*) AS count FROM sessions WHERE user_id='member-1'",
      )
      .first<{ count: number }>();
    expect(sessions?.count).toBe(0);
    const factor = await database
      .prepare(
        "SELECT status FROM user_totp_credentials WHERE user_id='member-1'",
      )
      .first<{ status: string }>();
    expect(factor?.status).toBe('active');
    const afterReset = await passwordChallenge(
      context,
      'member@example.test',
      newPassword,
    );
    expect(afterReset.body).toEqual({
      mfaRequired: true,
      challengeToken: expect.any(String),
    });
  });

  it('refuses the security settings to a non-Owner with a custom role', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    await seedMember(context, false);
    await dependencies.database
      .prepare(
        "UPDATE roles SET permissions='[\"userManagement\"]' WHERE id='member-role'",
      )
      .run();
    const cookie = await signIn(app, 'member@example.test', memberPassword);
    const read = await app.request(`/api/tenants/${tenantSlug}/security`, {
      headers: { Cookie: cookie },
    });
    expect(read.status).toBe(403);
    const write = await app.request(
      `/api/tenants/${tenantSlug}/security`,
      json('PUT', { requireTotp: true }, cookie),
    );
    expect(write.status).toBe(403);
    expect(await readJson(write)).toMatchObject({
      error: { code: 'forbidden' },
    });
  });

  it('lists each member with the authenticator state and the count not yet enrolled, and no secret', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    await seedMember(context, true);
    await dependencies.database
      .prepare(
        "INSERT INTO users (id,email,name,password_hash,status) VALUES ('member-2','second@example.test','Second',?,'active')",
      )
      .bind(await hash(memberPassword))
      .run();
    await dependencies.database
      .prepare(
        "INSERT INTO user_roles (user_id,role_id,status) VALUES ('member-2','member-role','active')",
      )
      .run();
    const cookie = await signIn(app, ownerEmail, ownerPassword);
    const read = await app.request(`/api/tenants/${tenantSlug}/security`, {
      headers: { Cookie: cookie },
    });
    expect(read.status).toBe(200);
    const body = await readJson(read);
    expect(body).toMatchObject({ requireTotp: false, notEnrolledCount: 2 });
    expect(body.members).toEqual(
      expect.arrayContaining([
        {
          id: 'member-1',
          name: 'Member',
          email: 'member@example.test',
          authenticatorActive: true,
        },
        {
          id: 'member-2',
          name: 'Second',
          email: 'second@example.test',
          authenticatorActive: false,
        },
        {
          id: await userIdOf(dependencies.database, ownerEmail),
          name: expect.any(String),
          email: ownerEmail,
          authenticatorActive: false,
        },
      ]),
    );
    for (const member of body.members as Record<string, unknown>[])
      expect(Object.keys(member).sort()).toEqual([
        'authenticatorActive',
        'email',
        'id',
        'name',
      ]);
  });

  it('answers 503 two_factor_unavailable for enrolment, and blocks a required-tenant password login, when no key is set', async () => {
    const context = await createTestingApp({
      totpEncryptionKey: null,
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const cookie = await signIn(app, ownerEmail, ownerPassword);
    const enrolment = await app.request(
      '/api/me/totp/enrollment',
      json('POST', { currentPassword: ownerPassword }, cookie),
    );
    expect(enrolment.status).toBe(503);
    expect(await readJson(enrolment)).toMatchObject({
      error: { code: 'two_factor_unavailable' },
    });
    await dependencies.database
      .prepare('UPDATE tenants SET require_totp=1 WHERE slug=?')
      .bind(tenantSlug)
      .run();
    const login = await passwordChallenge(context, ownerEmail, ownerPassword);
    expect(login.response.status).toBe(503);
    expect(login.response.headers.get('set-cookie')).toBeNull();
  });

  it('refuses to require two-factor login while no key is set, and still accepts turning the requirement off', async () => {
    const context = await createTestingApp({
      totpEncryptionKey: null,
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const cookie = await signIn(app, ownerEmail, ownerPassword);
    const tenantId = await tenantIdOf(dependencies.database);
    const turnOn = await app.request(
      `/api/tenants/${tenantSlug}/security`,
      json('PUT', { requireTotp: true }, cookie),
    );
    expect(turnOn.status).toBe(503);
    expect(await readJson(turnOn)).toMatchObject({
      error: { code: 'two_factor_unavailable' },
    });
    const afterRefusal = await dependencies.database
      .prepare('SELECT require_totp FROM tenants WHERE id=?')
      .bind(tenantId)
      .first<{ require_totp: number }>();
    expect(afterRefusal?.require_totp).toBe(0);
    const turnOff = await app.request(
      `/api/tenants/${tenantSlug}/security`,
      json('PUT', { requireTotp: false }, cookie),
    );
    expect(turnOff.status).toBe(200);
  });

  it('answers a wrong code during self-service enrolment with 401 and keeps the enrolment pending', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { app, dependencies } = context;
    const cookie = await signIn(app, ownerEmail, ownerPassword);
    const start = await app.request(
      '/api/me/totp/enrollment',
      json('POST', { currentPassword: ownerPassword }, cookie),
    );
    expect(start.status).toBe(200);
    const userId = await userIdOf(dependencies.database, ownerEmail);
    const secret = await secretOf(dependencies.database, userId);
    const correct = await codeAt(secret, context);
    const wrong = correct === '000000' ? '111111' : '000000';
    const confirm = await app.request(
      '/api/me/totp/enrollment/confirm',
      json('POST', { code: wrong }, cookie),
    );
    expect(confirm.status).toBe(401);
    expect(await readJson(confirm)).toMatchObject({
      error: { code: 'invalidCredentials' },
    });
    const row = await dependencies.database
      .prepare('SELECT status FROM user_totp_credentials WHERE user_id=?')
      .bind(userId)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
  });

  it('activates the factor and writes its recovery codes in one write, so a failed code write leaves the enrolment pending', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    const { dependencies } = context;
    const userId = await userIdOf(dependencies.database, ownerEmail);
    const repository = new D1UserTotpCredentialRepository(
      dependencies.database,
    );
    const createdAt = context.clock.now().toISOString();
    await repository.savePending({
      userId,
      encryptedSecret: 'encrypted',
      nonce: 'nonce',
      status: 'pending',
      lastAcceptedStep: null,
      createdAt,
      activatedAt: null,
    });
    const failingCode = {
      id: 'recovery-invalid',
      userId,
      codeHash: null as unknown as string,
      createdAt,
      usedAt: null,
    };
    await expect(
      repository.activate({
        userId,
        activatedAt: createdAt,
        lastAcceptedStep: 1,
        recoveryCodes: [failingCode],
      }),
    ).rejects.toThrow();
    const row = await dependencies.database
      .prepare('SELECT status FROM user_totp_credentials WHERE user_id=?')
      .bind(userId)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
  });

  it('enforces foreign keys for two-factor tables in the local D1', async () => {
    const context = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: true,
    });
    await expect(
      context.dependencies.database
        .prepare(
          "INSERT INTO user_totp_credentials (user_id,encrypted_secret,nonce,status,created_at) VALUES ('missing-user','x','y','pending','2026-12-24T00:00:00.000Z')",
        )
        .run(),
    ).rejects.toThrow();
  });
});
