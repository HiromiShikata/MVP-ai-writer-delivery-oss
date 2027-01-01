import { describe, expect, it, vi } from 'vitest';
import type { createApp } from './createApp';
import { runScheduledTasks } from './runScheduledTasks';
import { permissionCodes } from './shared/apiContract';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  type DatabaseSnapshot,
  initialAccounts,
  signIn,
} from './testing/app';

type TestApp = ReturnType<typeof createApp>;

type SeedDocument = {
  id: string;
  kind:
    'terms_of_service' | 'privacy_policy' | 'specified_commercial_transactions';
  version: number;
};

type AddedRow = {
  table: string;
  row: Readonly<Record<string, unknown>>;
};

const publishedDocuments: readonly SeedDocument[] = [
  { id: 'terms-v3', kind: 'terms_of_service', version: 3 },
  { id: 'privacy-v5', kind: 'privacy_policy', version: 5 },
  {
    id: 'specified-v7',
    kind: 'specified_commercial_transactions',
    version: 7,
  },
];

const currentConsent = {
  termsOfServiceVersion: 3,
  privacyPolicyVersion: 5,
  specifiedCommercialTransactionsVersion: 7,
};

const applicantPassword = 'FixtureApplicantPassword2026';
const applicantEmail = 'applicant@example.test';
const clockIso = '2026-12-24T00:00:00.000Z';
const expiryIso = '2026-12-25T00:00:00.000Z';

const validRequestBody = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  email: applicantEmail,
  ownerName: '試験 申込者',
  tenantName: '試験 株式会社',
  password: applicantPassword,
  consent: currentConsent,
  ...overrides,
});

const postJson = (app: TestApp, path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const seedDocuments = async (
  database: D1Database,
  documents: readonly SeedDocument[],
) => {
  for (const document of documents) {
    await database
      .prepare(
        'INSERT INTO LegalDocument (id, kind, version, body, effective_from) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(
        document.id,
        document.kind,
        document.version,
        `${document.kind} v${document.version}`,
        '2026-01-01T00:00:00.000Z',
      )
      .run();
  }
};

const addedRows = (
  before: DatabaseSnapshot,
  after: DatabaseSnapshot,
): AddedRow[] =>
  after.flatMap(({ table, rows }) => {
    const previous = new Set(
      (before.find((snapshot) => snapshot.table === table)?.rows ?? []).map(
        (row) => JSON.stringify(row),
      ),
    );
    return rows
      .filter((row) => !previous.has(JSON.stringify(row)))
      .map((row) => ({ table, row }));
  });

const countRows = async (database: D1Database, table: string) => {
  const row = await database
    .prepare(`SELECT COUNT(*) AS count FROM "${table}"`)
    .first<{ count: number }>();
  return row?.count ?? 0;
};

const signupRequestCount = async (database: D1Database) => {
  const row = await database
    .prepare('SELECT COUNT(*) AS count FROM signup_requests')
    .first<{ count: number }>();
  return row?.count ?? 0;
};

const verificationTokenFromMail = (text: string, appBaseUrl: string) => {
  const prefix = `${appBaseUrl}/signup/verify?token=`;
  const start = text.indexOf(prefix);
  expect(start).toBeGreaterThanOrEqual(0);
  return text.slice(start + prefix.length).split(/\s/u)[0] ?? '';
};

const cookieFrom = (response: Response) => {
  const cookie = response.headers.get('set-cookie');
  expect(cookie).toContain('session=');
  return (cookie ?? '').split(';', 1)[0] ?? '';
};

const requestSignupFlow = async (
  options: {
    documents?: readonly SeedDocument[];
    body?: Record<string, unknown>;
  } = {},
) => {
  const context = await createTestingApp({ selfSignupEnabled: true });
  await seedDocuments(
    context.dependencies.database,
    options.documents ?? publishedDocuments,
  );
  const before = await captureDatabaseSnapshot(context.dependencies.database);
  const response = await postJson(
    context.app,
    '/api/signup-requests',
    options.body ?? validRequestBody(),
  );
  const mail = context.mailSender.sent[0];
  const token =
    mail && mail.text.includes('/signup/verify')
      ? verificationTokenFromMail(mail.text, context.dependencies.appBaseUrl)
      : '';
  return { context, response, before, token };
};

const verifyWithToken = (app: TestApp, token: string) =>
  postJson(app, '/api/signup-verifications', { token });

const tenantCount = (context: { dependencies: { database: D1Database } }) =>
  countRows(context.dependencies.database, 'tenants');

const userCount = (context: { dependencies: { database: D1Database } }) =>
  countRows(context.dependencies.database, 'users');

const consentCount = (context: { dependencies: { database: D1Database } }) =>
  countRows(context.dependencies.database, 'UserLegalDocument');

describe('self sign-up routes behind the selfSignupEnabled flag', () => {
  it.each([
    {
      name: 'signup request',
      path: '/api/signup-requests',
      body: validRequestBody(),
    },
    {
      name: 'signup verification',
      path: '/api/signup-verifications',
      body: { token: 'any-token-value' },
    },
  ])(
    'returns 404, writes nothing, and sends no mail for $name when disabled',
    async ({ path, body }) => {
      const context = await createTestingApp({ selfSignupEnabled: false });
      await seedDocuments(context.dependencies.database, publishedDocuments);
      const before = await captureDatabaseSnapshot(
        context.dependencies.database,
      );

      const response = await postJson(context.app, path, body);

      expect(response.status).toBe(404);
      expect(
        await captureDatabaseSnapshot(context.dependencies.database),
      ).toEqual(before);
      expect(context.mailSender.sent).toEqual([]);
    },
  );

  it('accepts a signup request when enabled', async () => {
    const { response, context } = await requestSignupFlow();

    expect(response.status).toBe(202);
    expect(context.mailSender.sent).toHaveLength(1);
  });

  it('answers a signup verification when enabled instead of 404', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });

    const response = await verifyWithToken(context.app, 'unknown-token-value');

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalidToken' }),
      }),
    );
  });
});

describe('signup request validation', () => {
  it.each([
    {
      name: 'email is missing',
      body: validRequestBody({ email: undefined }),
    },
    {
      name: 'email is malformed',
      body: validRequestBody({ email: 'not-an-email' }),
    },
    {
      name: 'owner name is empty',
      body: validRequestBody({ ownerName: '' }),
    },
    {
      name: 'tenant name is empty',
      body: validRequestBody({ tenantName: '' }),
    },
    {
      name: 'password is 11 characters',
      body: validRequestBody({ password: 'Abcdefghi1!' }),
    },
    {
      name: 'terms of service version is missing',
      body: validRequestBody({
        consent: {
          privacyPolicyVersion: 5,
          specifiedCommercialTransactionsVersion: 7,
        },
      }),
    },
    {
      name: 'privacy policy version is missing',
      body: validRequestBody({
        consent: {
          termsOfServiceVersion: 3,
          specifiedCommercialTransactionsVersion: 7,
        },
      }),
    },
    {
      name: 'specified commercial transactions version is missing',
      body: validRequestBody({
        consent: {
          termsOfServiceVersion: 3,
          privacyPolicyVersion: 5,
        },
      }),
    },
  ])(
    'returns 400 invalid_request and writes nothing when $name',
    async ({ body }) => {
      const { context, response, before } = await requestSignupFlow({ body });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'invalid_request' }),
        }),
      );
      expect(
        addedRows(
          before,
          await captureDatabaseSnapshot(context.dependencies.database),
        ),
      ).toEqual([]);
      expect(context.mailSender.sent).toEqual([]);
    },
  );
});

describe('consent versions against published legal documents', () => {
  it.each([
    {
      name: 'no document is published for one kind',
      documents: publishedDocuments.filter(
        (document) => document.kind !== 'specified_commercial_transactions',
      ),
      consent: currentConsent,
    },
    {
      name: 'terms of service version is older than the current one',
      documents: [
        ...publishedDocuments,
        { id: 'terms-v2', kind: 'terms_of_service', version: 2 },
      ],
      consent: { ...currentConsent, termsOfServiceVersion: 2 },
    },
    {
      name: 'privacy policy version is newer than the current one',
      documents: publishedDocuments,
      consent: { ...currentConsent, privacyPolicyVersion: 6 },
    },
  ])(
    'returns 409 and writes nothing when $name',
    async ({ documents, consent }) => {
      const { context, response, before } = await requestSignupFlow({
        documents,
        body: validRequestBody({ consent }),
      });

      expect(response.status).toBe(409);
      expect(
        addedRows(
          before,
          await captureDatabaseSnapshot(context.dependencies.database),
        ),
      ).toEqual([]);
      expect(context.mailSender.sent).toEqual([]);
    },
  );
});

describe('valid signup request', () => {
  it('stores one pending request with hashed secrets and sends one verification mail', async () => {
    const { context, response, before, token } = await requestSignupFlow();
    const added = addedRows(
      before,
      await captureDatabaseSnapshot(context.dependencies.database),
    );

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true });
    expect(added).toHaveLength(1);
    const [stored] = added;
    expect(stored?.table).not.toBe('tenants');
    expect(stored?.table).not.toBe('users');
    const storedValues = Object.values(stored?.row ?? {}).map((value) =>
      String(value),
    );
    expect(storedValues).toEqual(
      expect.arrayContaining(['pending', clockIso, expiryIso, '3', '5', '7']),
    );
    expect(JSON.stringify(added.map(({ row }) => row))).not.toContain(token);
    expect(JSON.stringify(added.map(({ row }) => row))).not.toContain(
      applicantPassword,
    );
    expect(context.mailSender.sent).toHaveLength(1);
    const [mail] = context.mailSender.sent;
    expect(mail?.to).toBe(applicantEmail);
    expect(mail?.subject).toBe('メールアドレスの確認');
    expect(mail?.text).toContain(
      `${context.dependencies.appBaseUrl}/signup/verify?token=`,
    );
    expect(token.length).toBeGreaterThan(0);
  });

  it('creates no tenant and no user at the request stage', async () => {
    const { context, before } = await requestSignupFlow();
    const added = addedRows(
      before,
      await captureDatabaseSnapshot(context.dependencies.database),
    );

    expect(added).toHaveLength(1);
    expect(
      added
        .map(({ table }) => table)
        .filter((table) =>
          ['tenants', 'users', 'user_roles', 'UserLegalDocument'].includes(
            table,
          ),
        ),
    ).toEqual([]);
  });
});

describe('no account enumeration', () => {
  it('returns accepted, stores only a registered-status row, and mails the login and reset links when the email already belongs to a user', async () => {
    const { context, response, before } = await requestSignupFlow({
      body: validRequestBody({ email: initialAccounts.owner.email }),
    });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true });
    const rows = addedRows(
      before,
      await captureDatabaseSnapshot(context.dependencies.database),
    );
    expect(rows).toHaveLength(1);
    expect(context.mailSender.sent).toHaveLength(1);
    expect(context.mailSender.sent[0].text).toContain('/login');
    expect(context.mailSender.sent[0].text).toContain('/password-reset');
    expect(context.mailSender.sent[0].text).not.toContain('/signup/verify');
  });
});

describe('signup verification', () => {
  it('creates the unpaid tenant, the Owner user, consents, and a session for the owner', async () => {
    const { context, token } = await requestSignupFlow();
    const database = context.dependencies.database;
    const tenantsBefore = await tenantCount(context);
    const usersBefore = await userCount(context);

    const response = await verifyWithToken(context.app, token);

    expect(response.status).toBe(201);
    const body = (await response.json()) as { tenantSlug: string };
    expect(body.tenantSlug).toMatch(/^[a-z0-9-]+$/);
    expect(cookieFrom(response)).toContain('session=');
    expect(await tenantCount(context)).toBe(tenantsBefore + 1);
    expect(await userCount(context)).toBe(usersBefore + 1);
    const tenants = await database
      .prepare('SELECT id, name, slug, status FROM tenants WHERE name = ?')
      .bind('試験 株式会社')
      .all<{ id: string; name: string; slug: string; status: string }>();
    expect(tenants.results).toHaveLength(1);
    expect(tenants.results[0]).toEqual(
      expect.objectContaining({
        name: '試験 株式会社',
        slug: body.tenantSlug,
        status: 'unpaid',
      }),
    );
  });

  it('creates one user with the applicant data and a password that signs in', async () => {
    const { context, token } = await requestSignupFlow();

    const response = await verifyWithToken(context.app, token);
    expect(response.status).toBe(201);

    const users = await context.dependencies.database
      .prepare('SELECT id, name FROM users WHERE email = ?')
      .bind(applicantEmail)
      .all<{ id: string; name: string }>();
    expect(users.results).toHaveLength(1);
    expect(users.results[0]?.name).toBe('試験 申込者');
    await expect(
      signIn(context.app, applicantEmail, applicantPassword),
    ).resolves.toEqual(expect.any(String));
  });

  it('grants the user exactly one active Owner role for the new tenant with every permission', async () => {
    const { context, token } = await requestSignupFlow();
    const database = context.dependencies.database;
    await verifyWithToken(context.app, token);
    const user = await database
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(applicantEmail)
      .first<{ id: string }>();
    const tenant = await database
      .prepare('SELECT id FROM tenants WHERE name = ?')
      .bind('試験 株式会社')
      .first<{ id: string }>();

    const roles = await database
      .prepare(
        'SELECT r.tenant_id AS tenantId, r.name AS name, r.fixed AS fixed, r.permissions AS permissions, ur.status AS status FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      )
      .bind(user?.id ?? '')
      .all<{
        tenantId: string;
        name: string;
        fixed: number;
        permissions: string;
        status: string;
      }>();
    const activeRoles = roles.results.filter(
      (role) => role.status === 'active',
    );
    expect(activeRoles).toHaveLength(1);
    const [ownerRole] = activeRoles;
    expect(ownerRole?.tenantId).toBe(tenant?.id);
    expect(ownerRole?.name).toBe('Owner');
    expect(ownerRole?.fixed).toBe(1);
    expect(JSON.parse(ownerRole?.permissions ?? '[]')).toEqual(
      expect.arrayContaining([...permissionCodes]),
    );
  });

  it('records one consent per published document with the request consent time', async () => {
    const { context, token } = await requestSignupFlow();
    const database = context.dependencies.database;
    await verifyWithToken(context.app, token);
    const user = await database
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(applicantEmail)
      .first<{ id: string }>();

    const consents = await database
      .prepare(
        'SELECT legal_document_id AS legalDocumentId, consented_at AS consentedAt FROM UserLegalDocument WHERE user_id = ?',
      )
      .bind(user?.id ?? '')
      .all<{ legalDocumentId: string; consentedAt: string }>();
    expect(consents.results.map((row) => row.legalDocumentId).sort()).toEqual(
      publishedDocuments.map((document) => document.id).sort(),
    );
    expect(consents.results.every((row) => row.consentedAt === clockIso)).toBe(
      true,
    );
  });

  it('creates an account with the documents current at application time after newer documents take effect', async () => {
    const versionOneDocuments: readonly SeedDocument[] = [
      { id: 'terms-v1', kind: 'terms_of_service', version: 1 },
      { id: 'privacy-v1', kind: 'privacy_policy', version: 1 },
      {
        id: 'specified-v1',
        kind: 'specified_commercial_transactions',
        version: 1,
      },
    ];
    const versionOneConsent = {
      termsOfServiceVersion: 1,
      privacyPolicyVersion: 1,
      specifiedCommercialTransactionsVersion: 1,
    };
    const { context, response, token } = await requestSignupFlow({
      documents: versionOneDocuments,
      body: validRequestBody({ consent: versionOneConsent }),
    });
    expect(response.status).toBe(202);

    for (const document of versionOneDocuments) {
      await context.dependencies.database
        .prepare(
          'INSERT INTO LegalDocument (id, kind, version, body, effective_from) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(
          document.id.replace('-v1', '-v2'),
          document.kind,
          2,
          `${document.kind} v2`,
          '2026-12-24T01:00:00.000Z',
        )
        .run();
    }
    context.clock.advance(2 * 60);
    const verificationIso = context.clock.now().toISOString();
    const tenantsBefore = await tenantCount(context);
    const usersBefore = await userCount(context);

    const verification = await verifyWithToken(context.app, token);

    expect(verification.status).toBe(201);
    expect(await tenantCount(context)).toBe(tenantsBefore + 1);
    expect(await userCount(context)).toBe(usersBefore + 1);
    const user = await context.dependencies.database
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(applicantEmail)
      .first<{ id: string }>();
    const consents = await context.dependencies.database
      .prepare(
        'SELECT legal_document_id AS legalDocumentId, consented_at AS consentedAt FROM UserLegalDocument WHERE user_id = ?',
      )
      .bind(user?.id ?? '')
      .all<{ legalDocumentId: string; consentedAt: string }>();

    expect(consents.results.map((row) => row.legalDocumentId).sort()).toEqual(
      versionOneDocuments.map((document) => document.id).sort(),
    );
    expect(consents.results.map((row) => row.consentedAt)).toEqual([
      clockIso,
      clockIso,
      clockIso,
    ]);
    expect(verificationIso).not.toBe(clockIso);
  });

  it('marks the signup request verified', async () => {
    const { context, token, before } = await requestSignupFlow();
    const requestTable = addedRows(
      before,
      await captureDatabaseSnapshot(context.dependencies.database),
    )[0]?.table;
    expect(requestTable).toBeDefined();

    await verifyWithToken(context.app, token);

    const requestRows = await context.dependencies.database
      .prepare(`SELECT * FROM "${requestTable}"`)
      .all<Record<string, unknown>>();
    const values = requestRows.results.flatMap((row) =>
      Object.values(row).map((value) => String(value)),
    );
    expect(values).toContain('verified');
    expect(values).not.toContain('pending');
  });
});

describe('single use, expiry, and unknown tokens', () => {
  it('rejects a second use of the same token and creates no further rows', async () => {
    const { context, token } = await requestSignupFlow();
    expect((await verifyWithToken(context.app, token)).status).toBe(201);
    const tenantsAfterFirst = await tenantCount(context);
    const usersAfterFirst = await userCount(context);
    const consentsAfterFirst = await consentCount(context);

    const response = await verifyWithToken(context.app, token);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalidToken' }),
      }),
    );
    expect(await tenantCount(context)).toBe(tenantsAfterFirst);
    expect(await userCount(context)).toBe(usersAfterFirst);
    expect(await consentCount(context)).toBe(consentsAfterFirst);
  });

  it('answers the second of two simultaneous verifications of one link as a used link and creates one account', async () => {
    const { context, token } = await requestSignupFlow();
    const tenantsBefore = await tenantCount(context);
    const usersBefore = await userCount(context);

    const responses = await Promise.all([
      verifyWithToken(context.app, token),
      verifyWithToken(context.app, token),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 400,
    ]);
    const usedResponse = responses.find((response) => response.status === 400);
    expect(await usedResponse?.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalidToken' }),
      }),
    );
    expect(await tenantCount(context)).toBe(tenantsBefore + 1);
    expect(await userCount(context)).toBe(usersBefore + 1);
  });

  it.each([
    {
      name: 'the token is used more than 24 hours after the request',
      advanceMinutes: 24 * 60 + 1,
      tokenFrom: 'mail' as const,
    },
    {
      name: 'the token is unknown',
      advanceMinutes: 0,
      tokenFrom: 'random' as const,
    },
  ])(
    'returns 400 invalidToken and creates nothing when $name',
    async ({ advanceMinutes, tokenFrom }) => {
      const { context, token } =
        tokenFrom === 'mail'
          ? await requestSignupFlow()
          : await (async () => {
              const created = await createTestingApp({
                selfSignupEnabled: true,
              });
              await seedDocuments(
                created.dependencies.database,
                publishedDocuments,
              );
              return { context: created, token: 'unknown-token-value' };
            })();
      const before = await captureDatabaseSnapshot(
        context.dependencies.database,
      );
      context.clock.advance(advanceMinutes);

      const response = await verifyWithToken(context.app, token);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'invalidToken' }),
        }),
      );
      expect(
        addedRows(
          before,
          await captureDatabaseSnapshot(context.dependencies.database),
        ).filter(({ table }) =>
          ['tenants', 'users', 'user_roles', 'UserLegalDocument'].includes(
            table,
          ),
        ),
      ).toEqual([]);
    },
  );
});

describe('email registered between request and verification', () => {
  it('returns 409 email_already_registered, creates nothing, and leaves the request pending', async () => {
    const { context, token, before } = await requestSignupFlow();
    const database = context.dependencies.database;
    const requestTable = addedRows(
      before,
      await captureDatabaseSnapshot(database),
    )[0]?.table;
    await database
      .prepare(
        'INSERT INTO users (id, email, name, password_hash, status) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(
        'late-registered-user',
        applicantEmail,
        '後から登録',
        'stored-password-hash',
        'active',
      )
      .run();
    const tenantsBefore = await tenantCount(context);
    const usersBefore = await userCount(context);

    const response = await verifyWithToken(context.app, token);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'email_already_registered' }),
      }),
    );
    expect(await tenantCount(context)).toBe(tenantsBefore);
    expect(await userCount(context)).toBe(usersBefore);
    const requestRows = await database
      .prepare(`SELECT * FROM "${requestTable}"`)
      .all<Record<string, unknown>>();
    const values = requestRows.results.flatMap((row) =>
      Object.values(row).map((value) => String(value)),
    );
    expect(values).toContain('pending');
    expect(values).not.toContain('verified');
  });
});

describe('unpaid tenant access', () => {
  it('blocks tenant features for the owner of an unpaid tenant while the session and tenant listing still work', async () => {
    const { context, token } = await requestSignupFlow();
    const verification = await verifyWithToken(context.app, token);
    const { tenantSlug } = (await verification.json()) as {
      tenantSlug: string;
    };
    const cookie = cookieFrom(verification);

    const blocked = await context.app.request(
      `/api/tenants/${tenantSlug}/articles`,
      { headers: { Cookie: cookie } },
    );
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'tenant_unpaid' }),
      }),
    );

    const session = await context.app.request('/api/session', {
      headers: { Cookie: cookie },
    });
    expect(session.status).toBe(200);
    const sessionBody = (await session.json()) as {
      user: { tenants: Array<{ slug: string }> };
    };
    expect(sessionBody.user.tenants.map((tenant) => tenant.slug)).toContain(
      tenantSlug,
    );
  });

  it('allows the same owner into the tenant once the tenant is active', async () => {
    const { context, token } = await requestSignupFlow();
    const verification = await verifyWithToken(context.app, token);
    const { tenantSlug } = (await verification.json()) as {
      tenantSlug: string;
    };
    const cookie = cookieFrom(verification);
    await context.dependencies.database
      .prepare('UPDATE tenants SET status = ? WHERE slug = ?')
      .bind('active', tenantSlug)
      .run();

    const response = await context.app.request(
      `/api/tenants/${tenantSlug}/articles`,
      { headers: { Cookie: cookie } },
    );

    expect(response.status).toBe(200);
  });
});

describe('mail failure during signup request', () => {
  it('returns 500 internal_error and records an operator error report when mail sending throws', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });
    await seedDocuments(context.dependencies.database, publishedDocuments);
    vi.spyOn(context.mailSender, 'send').mockRejectedValue(
      new Error('mail transport unavailable'),
    );
    const reportsBefore = await countRows(
      context.dependencies.database,
      'operator_error_reports',
    );

    const response = await postJson(
      context.app,
      '/api/signup-requests',
      validRequestBody(),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'internal_error' }),
      }),
    );
    expect(
      await countRows(context.dependencies.database, 'operator_error_reports'),
    ).toBe(reportsBefore + 1);
  });

  it('does not consume the limit when the first mail send fails', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocuments(context.dependencies.database, publishedDocuments);
    const sendMail = context.mailSender.send.bind(context.mailSender);
    let sendCount = 0;
    vi.spyOn(context.mailSender, 'send').mockImplementation(async (mail) => {
      sendCount += 1;
      if (sendCount === 1) throw new Error('mail transport unavailable');
      await sendMail(mail);
    });

    const firstResponse = await postJson(
      context.app,
      signupRequestPath,
      validRequestBody(),
    );
    const retryResponse = await postJson(
      context.app,
      signupRequestPath,
      validRequestBody(),
    );

    expect(firstResponse.status).toBe(500);
    expect(retryResponse.status).toBe(202);
    expect(await retryResponse.json()).toEqual({ accepted: true });
    expect(context.mailSender.sent).toHaveLength(1);
  });
});

const signupRequestPath = '/api/signup-requests';

const seededSignupContext = async () => {
  const context = await createTestingApp({ selfSignupEnabled: true });
  await seedDocuments(context.dependencies.database, publishedDocuments);
  const before = await captureDatabaseSnapshot(context.dependencies.database);
  return { context, before };
};

const storedSignupRows = async (
  context: { dependencies: { database: D1Database } },
  before: DatabaseSnapshot,
) =>
  addedRows(
    before,
    await captureDatabaseSnapshot(context.dependencies.database),
  );

const swapLetterCase = (value: string) =>
  [...value]
    .map((character) =>
      character === character.toLowerCase()
        ? character.toUpperCase()
        : character.toLowerCase(),
    )
    .join('');

describe('signup request throttle per email', () => {
  it.each([
    {
      name: 'a repeat 9 minutes after the first request',
      gapMinutes: 9,
      expectedStatus: 429,
      expectedReason: 'signup_rate_limited',
      expectedRows: 1,
      expectedMails: 1,
    },
    {
      name: 'a repeat 10 minutes after the first request',
      gapMinutes: 10,
      expectedStatus: 202,
      expectedReason: null,
      expectedRows: 2,
      expectedMails: 2,
    },
  ])(
    'answers $expectedStatus for $name, stores a row and sends mail only when accepted',
    async ({
      gapMinutes,
      expectedStatus,
      expectedReason,
      expectedRows,
      expectedMails,
    }) => {
      const { context, before } = await seededSignupContext();
      await postJson(context.app, signupRequestPath, validRequestBody());
      context.clock.advance(gapMinutes);

      const response = await postJson(
        context.app,
        signupRequestPath,
        validRequestBody(),
      );

      expect(response.status).toBe(expectedStatus);
      if (expectedReason === null)
        expect(await response.json()).toEqual({ accepted: true });
      else
        expect(await response.json()).toEqual({
          error: expect.objectContaining({ code: expectedReason }),
        });
      expect(await storedSignupRows(context, before)).toHaveLength(
        expectedRows,
      );
      expect(context.mailSender.sent).toHaveLength(expectedMails);
    },
  );

  it('accepts the first five requests within 24 hours and answers 429 with no row or mail for the sixth', async () => {
    const { context, before } = await seededSignupContext();

    for (let attempt = 0; attempt < 6; attempt += 1) {
      context.clock.advance(10);
      const response = await postJson(
        context.app,
        signupRequestPath,
        validRequestBody(),
      );
      if (attempt < 5) {
        expect(response.status).toBe(202);
        expect(await response.json()).toEqual({ accepted: true });
      } else {
        expect(response.status).toBe(429);
        expect(await response.json()).toEqual({
          error: expect.objectContaining({ code: 'signup_rate_limited' }),
        });
      }
    }

    expect(await storedSignupRows(context, before)).toHaveLength(5);
    expect(context.mailSender.sent).toHaveLength(5);
  }, 180000);

  it('includes an estimate for when the sixth request may be retried', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocuments(context.dependencies.database, publishedDocuments);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      context.clock.advance(11);
      const response = await postJson(
        context.app,
        signupRequestPath,
        validRequestBody(),
      );
      expect(response.status).toBe(202);
    }

    context.clock.advance(11);
    const response = await postJson(
      context.app,
      signupRequestPath,
      validRequestBody(),
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: expect.objectContaining({
        message: expect.stringContaining('23時間'),
      }),
    });
  }, 180000);
});

describe('signup request throttle per client IP', () => {
  it('answers 429 signup_rate_limited with no row and no mail for the eleventh request from one client IP', async () => {
    const { context, before } = await seededSignupContext();
    const requestFromIp = (email: string) =>
      context.app.request(signupRequestPath, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '203.0.113.7',
        },
        body: JSON.stringify(validRequestBody({ email })),
      });
    for (let index = 0; index < 10; index += 1) {
      const accepted = await requestFromIp(`applicant-${index}@example.test`);
      expect(accepted.status).toBe(202);
    }

    const response = await requestFromIp('applicant-10@example.test');

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: {
        code: 'signup_rate_limited',
        message:
          '短時間に申込みが多すぎます。1時間ほど空けて再度お試しください',
      },
    });
    expect(await storedSignupRows(context, before)).toHaveLength(10);
    expect(context.mailSender.sent).toHaveLength(10);
  }, 180000);
});

describe('signup request atomicity', () => {
  it('accepts exactly one of two overlapping requests for the same email', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocuments(context.dependencies.database, publishedDocuments);

    const responses = await Promise.all([
      postJson(context.app, signupRequestPath, validRequestBody()),
      postJson(context.app, signupRequestPath, validRequestBody()),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      202, 429,
    ]);
    expect(context.mailSender.sent).toHaveLength(1);
  });
});

describe('scheduled signup request cleanup', () => {
  it('deletes a signup request after 48 hours and link expiry when enabled', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocuments(context.dependencies.database, publishedDocuments);

    const response = await postJson(
      context.app,
      signupRequestPath,
      validRequestBody(),
    );
    expect(response.status).toBe(202);

    context.clock.advance(49 * 60);
    await runScheduledTasks(context.dependencies);

    expect(await signupRequestCount(context.dependencies.database)).toBe(0);
  });

  it('keeps a signup request that is not older than 48 hours when enabled', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocuments(context.dependencies.database, publishedDocuments);

    const response = await postJson(
      context.app,
      signupRequestPath,
      validRequestBody(),
    );
    expect(response.status).toBe(202);

    context.clock.advance(47 * 60);
    await runScheduledTasks(context.dependencies);

    expect(await signupRequestCount(context.dependencies.database)).toBe(1);
  });

  it('keeps an old signup request when disabled', async () => {
    const context = await createTestingApp({ selfSignupEnabled: false });
    const requestedAt = new Date(
      context.clock.now().getTime() - 3 * 24 * 60 * 60 * 1000,
    ).toISOString();
    await context.dependencies.database
      .prepare(
        'INSERT INTO signup_requests (token_hash,email,owner_name,tenant_name,password_hash,terms_of_service_version,privacy_policy_version,specified_commercial_transactions_version,consented_at,expires_at,status,verified_at,requested_at,client_ip) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        'expired-token-hash',
        'disabled@example.test',
        '無効化申込者',
        '無効化会社',
        'stored-password-hash',
        3,
        5,
        7,
        requestedAt,
        requestedAt,
        'pending',
        null,
        requestedAt,
        '203.0.113.8',
      )
      .run();

    await runScheduledTasks(context.dependencies);

    expect(await signupRequestCount(context.dependencies.database)).toBe(1);
  });
});

describe('verification among many pending requests', () => {
  it('verifies the target token while 50 other pending requests exist', async () => {
    const { context, token } = await requestSignupFlow();
    for (let index = 0; index < 50; index += 1) {
      const response = await context.app.request(signupRequestPath, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': `203.0.113.${index + 1}`,
        },
        body: JSON.stringify(
          validRequestBody({ email: `pending-${index}@example.test` }),
        ),
      });
      expect(response.status).toBe(202);
    }

    const response = await verifyWithToken(context.app, token);

    expect(response.status).toBe(201);
    expect(context.mailSender.sent).toHaveLength(51);
  }, 180000);
});

describe('token reuse after verification with altered spelling', () => {
  it.each([
    { name: 'the letter case is changed', alter: swapLetterCase },
    {
      name: 'trailing whitespace is added',
      alter: (token: string) => `${token} `,
    },
  ])(
    'returns 400 invalidToken and creates nothing when $name',
    async ({ alter }) => {
      const { context, token } = await requestSignupFlow();
      expect((await verifyWithToken(context.app, token)).status).toBe(201);
      const altered = alter(token);
      expect(altered).not.toBe(token);
      const tenantsAfterFirst = await tenantCount(context);
      const usersAfterFirst = await userCount(context);
      const consentsAfterFirst = await consentCount(context);

      const response = await verifyWithToken(context.app, altered);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'invalidToken' }),
        }),
      );
      expect(await tenantCount(context)).toBe(tenantsAfterFirst);
      expect(await userCount(context)).toBe(usersAfterFirst);
      expect(await consentCount(context)).toBe(consentsAfterFirst);
    },
  );
});
