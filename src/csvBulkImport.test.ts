import { describe, expect, it, vi } from 'vitest';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  initialAccounts,
  signIn,
  type DatabaseSnapshot,
} from './testing/app';
import {
  createPreparation,
  registerPreparationHooks,
} from './testing/preparation';

const jsonRequest = (
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  path: string,
  method: string,
  body: unknown,
  cookie: string,
) =>
  app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });

const userCsv = [
  'email,role,delivery_channels',
  'new-member@example.test,記事担当,架空制作メールマガジン',
  `${initialAccounts.owner.email},記事担当,`,
  'not-an-email,記事担当,',
].join('\n');

const channelCsv = [
  'name,reader_description',
  'X 投稿,展示会の来場者',
  'X 投稿,重複',
  'Y 投稿,別の説明',
  '架空制作メールマガジン,既存の名前',
].join('\n');

const createCsvTestingApp = async (
  options: Parameters<typeof createTestingApp>[0] = {},
) => {
  const context = await createTestingApp(options);
  context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED = 'true';
  return context;
};

async function prepareTenant(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  cookie: string,
) {
  const role = await jsonRequest(
    app,
    '/api/tenants/example-corp/roles',
    'POST',
    { name: '記事担当', permissions: [] },
    cookie,
  );
  const roleId = ((await role.json()) as { id: string }).id;
  const channel = await jsonRequest(
    app,
    '/api/tenants/example-corp/delivery-channels',
    'POST',
    { name: '架空制作メールマガジン', readerDescription: '' },
    cookie,
  );
  return { roleId, channelStatus: channel.status };
}

async function insertCrossTenantUser(
  database: Awaited<
    ReturnType<typeof createTestingApp>
  >['dependencies']['database'],
) {
  await database
    .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
    .bind(
      'cross-tenant-user',
      'cross-tenant@example.test',
      '別テナント',
      'hash',
      'active',
    )
    .run();
}

type Prepared = {
  snapshot?: DatabaseSnapshot;
  roleId?: string;
  channelStatus?: number;
  invitationStatus?: number;
  invitationUrl?: string;
};

const prepareFixture = (
  seed: (
    context: Awaited<ReturnType<typeof createTestingApp>>,
    cookie: string,
  ) => Promise<Partial<Prepared>>,
): Prepared => {
  const prepared: Prepared = {};
  registerPreparationHooks(
    createPreparation([
      async () => {
        const context = await createTestingApp();
        const cookie = await signIn(
          context.app,
          initialAccounts.owner.email,
          initialAccounts.owner.password,
        );
        Object.assign(prepared, await seed(context, cookie));
        prepared.snapshot = await captureDatabaseSnapshot(
          context.dependencies.database,
        );
      },
    ]),
  );
  return prepared;
};

const tenantFixture = prepareFixture((context, cookie) =>
  prepareTenant(context.app, cookie),
);

const crossTenantFixture = prepareFixture(async (context, cookie) => {
  const tenant = await prepareTenant(context.app, cookie);
  await insertCrossTenantUser(context.dependencies.database);
  return tenant;
});

const invitationFixture = prepareFixture(async (context, cookie) => {
  const tenant = await prepareTenant(context.app, cookie);
  await insertCrossTenantUser(context.dependencies.database);
  const invitation = await jsonRequest(
    context.app,
    '/api/tenants/example-corp/user-invitations',
    'POST',
    {
      email: 'cross-tenant@example.test',
      roleId: tenant.roleId,
      deliveryChannelIds: [],
    },
    cookie,
  );
  const { invitationUrl } = (await invitation.json()) as {
    invitationUrl: string;
  };
  return { ...tenant, invitationStatus: invitation.status, invitationUrl };
});

const secondInvitationFailureFixture = prepareFixture(
  async (context, cookie) => {
    await context.dependencies.database
      .prepare(
        "CREATE TRIGGER fail_second_invitation BEFORE INSERT ON invitations WHEN NEW.email='second@example.test' BEGIN SELECT RAISE(ABORT, 'DB write failed'); END",
      )
      .run();
    return prepareTenant(context.app, cookie);
  },
);

describe('CSV bulk registration', () => {
  it.each([
    ['/api/tenants/example-corp/users/csv-import', undefined],
    ['/api/tenants/example-corp/users/csv-import', 'false'],
    ['/api/tenants/example-corp/users/csv-import', 'true'],
    ['/api/tenants/example-corp/delivery-channels/csv-import', undefined],
    ['/api/tenants/example-corp/delivery-channels/csv-import', 'false'],
    ['/api/tenants/example-corp/delivery-channels/csv-import', 'true'],
  ])('controls %s with CSV_BULK_IMPORT_ENABLED=%s', async (path, flag) => {
    const context = await createTestingApp();
    if (flag === undefined)
      delete context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED;
    else context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED = flag;
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const response = await jsonRequest(
      context.app,
      path,
      'POST',
      {
        csvText: path.includes('/users/')
          ? 'email,role,delivery_channels\nnew@example.test,記事担当,'
          : 'name,reader_description\nNew,説明',
        commit: false,
      },
      cookie,
    );
    expect(response.status).toBe(flag === 'true' ? 200 : 404);
  });

  it.each([undefined, 'false', 'true'])(
    'reports csvBulkImportEnabled for CSV_BULK_IMPORT_ENABLED=%s',
    async (flag) => {
      const context = await createTestingApp();
      if (flag === undefined)
        delete context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED;
      else context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED = flag;
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const response = await context.app.request('/api/session', {
        headers: { Cookie: cookie },
      });
      expect(response.status).toBe(200);
      expect(
        ((await response.json()) as { csvBulkImportEnabled: boolean })
          .csvBulkImportEnabled,
      ).toBe(flag === 'true');
    },
  );

  it('previews a user CSV without writing anything', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: tenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(tenantFixture.channelStatus).toBe(201);
    const database = context.dependencies.database;
    const before = await database
      .prepare('SELECT COUNT(*) AS count FROM invitations')
      .first<{ count: number }>();
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      { csvText: userCsv, commit: false },
      cookie,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      committed: boolean;
      rows: { line: number; outcome: { kind: string } }[];
    };
    expect(body.committed).toBe(false);
    expect(body.rows.map((row) => [row.line, row.outcome.kind])).toEqual([
      [2, 'create'],
      [3, 'update'],
      [4, 'error'],
    ]);
    const after = await database
      .prepare('SELECT COUNT(*) AS count FROM invitations')
      .first<{ count: number }>();
    expect(after?.count).toBe(before?.count);
  });

  it('rejects a row that would demote the last owner and registers the other valid rows', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: tenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const database = context.dependencies.database;
    const ownerId = (
      await database
        .prepare('SELECT id FROM users WHERE email=?')
        .bind(initialAccounts.owner.email)
        .first<{ id: string }>()
    )?.id;
    const rolesBefore = await database
      .prepare(
        'SELECT role_id FROM user_roles WHERE user_id=? ORDER BY role_id',
      )
      .bind(ownerId)
      .all<{ role_id: string }>();
    expect(tenantFixture.channelStatus).toBe(201);
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      { csvText: userCsv, commit: true },
      cookie,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      committed: boolean;
      createdCount: number;
      updatedCount: number;
      errorCount: number;
    };
    expect(body).toMatchObject({
      committed: true,
      createdCount: 1,
      updatedCount: 0,
      errorCount: 2,
    });
    const invitation = await database
      .prepare('SELECT role_id FROM invitations WHERE email=?')
      .bind('new-member@example.test')
      .first<{ role_id: string }>();
    expect(invitation?.role_id).toBe(tenantFixture.roleId);
    const rolesAfter = await database
      .prepare(
        'SELECT role_id FROM user_roles WHERE user_id=? ORDER BY role_id',
      )
      .bind(ownerId)
      .all<{ role_id: string }>();
    expect(rolesAfter.results).toEqual(rolesBefore.results);
    const invalid = await database
      .prepare('SELECT COUNT(*) AS count FROM invitations WHERE email=?')
      .bind('not-an-email')
      .first<{ count: number }>();
    expect(invalid?.count).toBe(0);
  });

  it('replaces the existing channels of the owner who keeps the owner role', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: tenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const ownerCsv = [
      'email,role,delivery_channels',
      `${initialAccounts.owner.email},Owner,架空制作メールマガジン`,
    ].join('\n');
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      { csvText: ownerCsv, commit: true },
      cookie,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      committed: true,
      updatedCount: 1,
      errorCount: 0,
    });
    const database = context.dependencies.database;
    const owner = await database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(initialAccounts.owner.email)
      .first<{ id: string }>();
    const channels = await database
      .prepare('SELECT channel_id FROM user_channels WHERE user_id=?')
      .bind(owner?.id)
      .all<{ channel_id: string }>();
    expect(channels.results).toHaveLength(1);
  });

  it('rejects a user CSV whose header is not the expected one', async () => {
    const context = await createCsvTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      { csvText: 'mail,role\na@example.test,記事担当', commit: false },
      cookie,
    );
    expect(response.status).toBe(400);
  });

  it('registers only the valid delivery channel rows', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: tenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(tenantFixture.channelStatus).toBe(201);
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/delivery-channels/csv-import',
      'POST',
      { csvText: channelCsv, commit: true },
      cookie,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      committed: true,
      createdCount: 1,
      errorCount: 3,
    });
    const rows = await context.dependencies.database
      .prepare(
        'SELECT name, reader_description FROM delivery_channels WHERE name=?',
      )
      .bind('Y 投稿')
      .all<{ name: string; reader_description: string }>();
    expect(rows.results).toEqual([
      { name: 'Y 投稿', reader_description: '別の説明' },
    ]);
    const duplicateRows = await context.dependencies.database
      .prepare(
        'SELECT name, reader_description FROM delivery_channels WHERE name=?',
      )
      .bind('X 投稿')
      .all<{ name: string; reader_description: string }>();
    expect(duplicateRows.results).toEqual([]);
  });

  it('requires a signed-in user for the CSV import endpoints', async () => {
    const context = await createCsvTestingApp();
    const response = await context.app.request(
      '/api/tenants/example-corp/users/csv-import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText: userCsv, commit: false }),
      },
    );
    expect(response.status).toBe(401);
  });

  it("previews an email of another tenant's user as a new invitation without revealing the user", async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: crossTenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(crossTenantFixture.channelStatus).toBe(201);
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      {
        csvText:
          'email,role,delivery_channels\ncross-tenant@example.test,記事担当,',
        commit: false,
      },
      cookie,
    );
    const body = (await response.json()) as {
      rows: { outcome: { kind: string } }[];
    };
    expect(body.rows[0].outcome.kind).toBe('create');
    expect(JSON.stringify(body)).not.toContain('cross-tenant-user');
    expect(JSON.stringify(body)).not.toContain('このメールは別のテナント');
  });

  it("invites an email of another tenant's user without adding a role in the target tenant", async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: crossTenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(crossTenantFixture.channelStatus).toBe(201);
    const before = await context.dependencies.database
      .prepare(
        'SELECT COUNT(*) AS count FROM user_roles WHERE user_id=? AND role_id IN (SELECT id FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=?))',
      )
      .bind('cross-tenant-user', 'example-corp')
      .first<{ count: number }>();
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      {
        csvText:
          'email,role,delivery_channels\ncross-tenant@example.test,記事担当,',
        commit: true,
      },
      cookie,
    );
    const body = (await response.json()) as { errorCount: number };
    const invitations = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM invitations WHERE email=?')
      .bind('cross-tenant@example.test')
      .first<{ count: number }>();
    const after = await context.dependencies.database
      .prepare(
        'SELECT COUNT(*) AS count FROM user_roles WHERE user_id=? AND role_id IN (SELECT id FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=?))',
      )
      .bind('cross-tenant-user', 'example-corp')
      .first<{ count: number }>();
    expect(after?.count).toBe(before?.count);
    expect(body.errorCount).toBe(0);
    expect(invitations?.count).toBe(1);
  });

  it('reports an invitation mail failure without exposing the full email or token', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: tenantFixture.snapshot,
    });
    vi.spyOn(context.mailSender, 'send').mockRejectedValue(
      new Error('mail failed'),
    );
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(tenantFixture.channelStatus).toBe(201);
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      {
        csvText:
          'email,role,delivery_channels\nmail-failure@example.test,記事担当,',
        commit: true,
      },
      cookie,
    );
    const body = (await response.json()) as {
      mailUndeliveredCount: number;
      createdCount: number;
    };
    expect(consoleError).toHaveBeenCalledOnce();
    const message = String(consoleError.mock.calls[0]?.[0]);
    expect(message).toContain('example.test');
    expect(message).not.toContain('mail-failure@example.test');
    expect(body).toMatchObject({ mailUndeliveredCount: 1, createdCount: 1 });
    consoleError.mockRestore();
  });

  it('continues processing after one invitation write fails', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: secondInvitationFailureFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    expect(secondInvitationFailureFixture.channelStatus).toBe(201);
    const response = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/users/csv-import',
      'POST',
      {
        csvText:
          'email,role,delivery_channels\nfirst@example.test,記事担当,\nsecond@example.test,記事担当,\nthird@example.test,記事担当,',
        commit: true,
      },
      cookie,
    );
    const body = (await response.json()) as {
      rows: { outcome: { kind: string; message?: string } }[];
      errorCount: number;
    };
    expect(response.status).toBe(200);
    expect(body.rows.map((row) => row.outcome.kind)).toEqual([
      'create',
      'error',
      'create',
    ]);
    expect(body.rows[1]?.outcome.message).toBe('DB への登録に失敗しました');
    expect(body.errorCount).toBe(1);
  });
});

describe('invitation acceptance for an email already in use', () => {
  it('answers 409 without writing when the invited email belongs to another tenant user', async () => {
    const context = await createCsvTestingApp({
      databaseSnapshot: invitationFixture.snapshot,
    });
    expect(invitationFixture.channelStatus).toBe(201);
    expect(invitationFixture.invitationStatus).toBe(201);
    const token = new URL(invitationFixture.invitationUrl ?? '').pathname
      .split('/')
      .pop();
    const accepted = await context.app.request(
      `/api/invitations/${token}/acceptance`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '招待された人',
          password: 'LongEnoughPassword2026!',
        }),
      },
    );
    const usersWithEmail = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM users WHERE email=?')
      .bind('cross-tenant@example.test')
      .first<{ count: number }>();
    const rolesInTenant = await context.dependencies.database
      .prepare(
        'SELECT COUNT(*) AS count FROM user_roles WHERE user_id=? AND role_id=?',
      )
      .bind('cross-tenant-user', invitationFixture.roleId)
      .first<{ count: number }>();
    expect(accepted.status).toBe(409);
    expect(accepted.headers.get('set-cookie')).toBeNull();
    expect(usersWithEmail?.count).toBe(1);
    expect(rolesInTenant?.count).toBe(0);
  });

  it('does not answer 409 with the CSV import flag off, as main does', async () => {
    const context = await createTestingApp({
      databaseSnapshot: invitationFixture.snapshot,
    });
    expect(invitationFixture.channelStatus).toBe(201);
    expect(invitationFixture.invitationStatus).toBe(201);
    const token = new URL(invitationFixture.invitationUrl ?? '').pathname
      .split('/')
      .pop();
    const accepted = await context.app.request(
      `/api/invitations/${token}/acceptance`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '招待された人',
          password: 'LongEnoughPassword2026!',
        }),
      },
    );
    expect(accepted.status).not.toBe(409);
  });
});
