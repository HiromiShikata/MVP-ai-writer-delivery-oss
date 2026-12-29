import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const jsonRequest = (
  app: ReturnType<typeof import('./createApp').createApp>,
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

const expectConflictResponse = async (response: Response) => {
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body).toEqual({
    error: {
      code: 'conflict',
      message: expect.stringMatching(/[\u3040-\u30ff\u3400-\u9fff]/),
    },
  });
};

describe('fixed roles and tenant-scoped user membership', () => {
  it.each(['SuperAdmin', 'superadmin', ' Owner '])(
    'rejects a tenant role named %s without writing it',
    async (name) => {
      const context = await createTestingApp();
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const tenant = await context.dependencies.database
        .prepare('SELECT id FROM tenants WHERE slug=?')
        .bind('example-corp')
        .first<{ id: string }>();
      const before = await context.dependencies.database
        .prepare('SELECT COUNT(*) AS count FROM roles WHERE tenant_id=?')
        .bind(tenant?.id)
        .first<{ count: number }>();
      const response = await jsonRequest(
        context.app,
        '/api/tenants/example-corp/roles',
        'POST',
        { name, permissions: [] },
        cookie,
      );
      await expectConflictResponse(response);
      const after = await context.dependencies.database
        .prepare('SELECT COUNT(*) AS count FROM roles WHERE tenant_id=?')
        .bind(tenant?.id)
        .first<{ count: number }>();
      expect(after?.count).toBe(before?.count);
    },
  );

  it('rejects a duplicate tenant role name after trimming and case folding', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const first = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '編集者', permissions: [] },
      cookie,
    );
    expect(first.status).toBe(201);
    const before = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM roles WHERE tenant_id=?')
      .bind(
        (
          await context.dependencies.database
            .prepare('SELECT id FROM tenants WHERE slug=?')
            .bind('example-corp')
            .first<{ id: string }>()
        )?.id,
      )
      .first<{ count: number }>();
    const duplicate = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '  編集者  ', permissions: [] },
      cookie,
    );
    await expectConflictResponse(duplicate);
    const after = await context.dependencies.database
      .prepare('SELECT COUNT(*) AS count FROM roles WHERE tenant_id=?')
      .bind(
        (
          await context.dependencies.database
            .prepare('SELECT id FROM tenants WHERE slug=?')
            .bind('example-corp')
            .first<{ id: string }>()
        )?.id,
      )
      .first<{ count: number }>();
    expect(after?.count).toBe(before?.count);
  });

  it.each([
    ['reserved name', 'Owner', '編集者'],
    ['name used by another role', '編集者', '編集者'],
  ])(
    'rejects renaming a tenant role to a %s without changing the stored name',
    async (_caseName, targetName, originalName) => {
      const context = await createTestingApp();
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const original = await jsonRequest(
        context.app,
        '/api/tenants/example-corp/roles',
        'POST',
        { name: originalName, permissions: [] },
        cookie,
      );
      expect(original.status).toBe(201);
      const target = await jsonRequest(
        context.app,
        '/api/tenants/example-corp/roles',
        'POST',
        { name: '別名', permissions: [] },
        cookie,
      );
      expect(target.status).toBe(201);
      const roleId = ((await target.json()) as { id: string }).id;
      const response = await jsonRequest(
        context.app,
        `/api/tenants/example-corp/roles/${roleId}`,
        'PUT',
        { name: targetName, permissions: [] },
        cookie,
      );
      await expectConflictResponse(response);
      const stored = await context.dependencies.database
        .prepare('SELECT name FROM roles WHERE id=?')
        .bind(roleId)
        .first<{ name: string }>();
      expect(stored?.name).toBe('別名');
    },
  );

  it('allows renaming a tenant role to its own current name', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const created = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '編集者', permissions: [] },
      cookie,
    );
    const roleId = ((await created.json()) as { id: string }).id;
    const response = await jsonRequest(
      context.app,
      `/api/tenants/example-corp/roles/${roleId}`,
      'PUT',
      { name: '編集者', permissions: [] },
      cookie,
    );
    expect(response.status).toBe(200);
  });

  it('returns fixed roles first and then non-fixed roles by ascending name', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    for (const name of ['Zebra', 'Alpha']) {
      const response = await jsonRequest(
        context.app,
        '/api/tenants/example-corp/roles',
        'POST',
        { name, permissions: [] },
        cookie,
      );
      expect(response.status).toBe(201);
    }
    const response = await context.app.request(
      '/api/tenants/example-corp/roles',
      { headers: { Cookie: cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      items: { name: string; fixed: boolean }[];
    };
    expect(body.items.map((role) => role.name)).toEqual([
      'Owner',
      'Alpha',
      'Zebra',
    ]);
    expect(body.items[0]?.fixed).toBe(true);
  });

  it('rejects renaming a tenant role to a fixed role name without writing it', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '編集者', permissions: [] },
      cookie,
    );
    const roleId = ((await role.json()) as { id: string }).id;
    const response = await jsonRequest(
      context.app,
      `/api/tenants/example-corp/roles/${roleId}`,
      'PUT',
      { name: 'OWNER', permissions: [] },
      cookie,
    );
    expect(response.status).toBe(409);
    const stored = await context.dependencies.database
      .prepare('SELECT name FROM roles WHERE id=?')
      .bind(roleId)
      .first<{ name: string }>();
    expect(stored?.name).toBe('編集者');
  });

  it('does not grant SuperAdmin to a tenant role whose name is SuperAdmin', async () => {
    const context = await createTestingApp();
    const tenant = await context.dependencies.database
      .prepare('SELECT id FROM tenants WHERE slug=?')
      .bind('example-corp')
      .first<{ id: string }>();
    await context.dependencies.database
      .prepare('INSERT INTO roles VALUES (?,?,?,?,0)')
      .bind('tenant-superadmin', tenant?.id, 'SuperAdmin', '[]')
      .run();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const owner = await context.dependencies.database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(initialAccounts.owner.email)
      .first<{ id: string }>();
    await context.dependencies.database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind(owner?.id, 'tenant-superadmin', 'active')
      .run();
    const response = await context.app.request('/api/session', {
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
    expect(
      ((await response.json()) as { user: { isSuperAdmin: boolean } }).user
        .isSuperAdmin,
    ).toBe(false);
  });

  it('replaces only the current tenant rows and returns only current-tenant ids', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const owner = await context.dependencies.database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(initialAccounts.owner.email)
      .first<{ id: string }>();
    await context.dependencies.database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind('tenant-2', '架空制作株式会社 検証', 'second', 'active')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
      .bind('role-2', 'tenant-2', '編集者', '[]', 0)
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
      .bind('channel-2', 'tenant-2', '検証配信', '架空制作株式会社の検証読者')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind(owner?.id, 'role-2', 'active')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO user_channels VALUES (?,?)')
      .bind(owner?.id, 'channel-2')
      .run();
    const ownerRole = await context.dependencies.database
      .prepare(
        'SELECT roles.id FROM roles JOIN tenants ON roles.tenant_id=tenants.id WHERE tenants.slug=? AND roles.name=?',
      )
      .bind('example-corp', 'Owner')
      .first<{ id: string }>();
    const response = await jsonRequest(
      context.app,
      `/api/tenants/example-corp/users/${owner?.id}`,
      'PUT',
      { roleIds: [ownerRole?.id], deliveryChannelIds: [], status: 'active' },
      cookie,
    );
    expect(response.status).toBe(200);
    const otherRole = await context.dependencies.database
      .prepare('SELECT status FROM user_roles WHERE user_id=? AND role_id=?')
      .bind(owner?.id, 'role-2')
      .first<{ status: string }>();
    const otherChannel = await context.dependencies.database
      .prepare(
        'SELECT channel_id FROM user_channels WHERE user_id=? AND channel_id=?',
      )
      .bind(owner?.id, 'channel-2')
      .first();
    expect(otherRole?.status).toBe('active');
    expect(otherChannel?.channel_id).toBe('channel-2');
    const detail = await context.app.request(
      `/api/tenants/example-corp/users/${owner?.id}`,
      { headers: { Cookie: cookie } },
    );
    expect(await detail.json()).toMatchObject({
      user: { roleIds: [ownerRole?.id], deliveryChannelIds: [] },
    });
  });

  it('disables only the current tenant membership while keeping the user active', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const owner = await context.dependencies.database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(initialAccounts.owner.email)
      .first<{ id: string }>();
    await context.dependencies.database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind('tenant-2', '架空制作株式会社 検証', 'second', 'active')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
      .bind('role-2', 'tenant-2', '編集者', '[]', 0)
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind(owner?.id, 'role-2', 'active')
      .run();
    const ownerRole = await context.dependencies.database
      .prepare(
        'SELECT roles.id FROM roles JOIN tenants ON roles.tenant_id=tenants.id WHERE tenants.slug=? AND roles.name=?',
      )
      .bind('example-corp', 'Owner')
      .first<{ id: string }>();

    const response = await jsonRequest(
      context.app,
      `/api/tenants/example-corp/users/${owner?.id}`,
      'PUT',
      { roleIds: [ownerRole?.id], deliveryChannelIds: [], status: 'disabled' },
      cookie,
    );
    expect(response.status).toBe(200);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM users WHERE id=?')
        .bind(owner?.id)
        .first<{ status: string }>(),
    ).toMatchObject({ status: 'active' });
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM user_roles WHERE user_id=? AND role_id=?')
        .bind(owner?.id, 'role-2')
        .first<{ status: string }>(),
    ).toMatchObject({ status: 'active' });
    const superAdminCookie = await signIn(
      context.app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    const users = await context.app.request('/api/tenants/example-corp/users', {
      headers: { Cookie: superAdminCookie },
    });
    expect(await users.json()).toMatchObject({
      items: [{ id: owner?.id, status: 'disabled' }],
    });
    const detail = await context.app.request(
      `/api/tenants/example-corp/users/${owner?.id}`,
      { headers: { Cookie: superAdminCookie } },
    );
    expect(await detail.json()).toMatchObject({
      user: { id: owner?.id, status: 'disabled' },
    });
  });

  it.each([
    [{ roleIds: [], deliveryChannelIds: [], status: 'active' }, 'empty roles'],
    [
      { roleIds: ['role-2'], deliveryChannelIds: [], status: 'active' },
      'foreign role',
    ],
    [
      {
        roleIds: ['OWNER_ROLE_ID'],
        deliveryChannelIds: ['channel-2'],
        status: 'active',
      },
      'foreign channel',
    ],
    [
      { roleIds: ['OWNER_ROLE_ID'], deliveryChannelIds: [], status: 'unknown' },
      'invalid status',
    ],
  ])('rejects %s without writing', async (body) => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const owner = await context.dependencies.database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(initialAccounts.owner.email)
      .first<{ id: string }>();
    const ownerRole = await context.dependencies.database
      .prepare(
        'SELECT roles.id FROM roles JOIN tenants ON roles.tenant_id=tenants.id WHERE tenants.slug=? AND roles.name=?',
      )
      .bind('example-corp', 'Owner')
      .first<{ id: string }>();
    await context.dependencies.database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind('tenant-2', '架空制作株式会社 検証', 'second', 'active')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
      .bind('channel-2', 'tenant-2', '検証配信', '架空制作株式会社の検証読者')
      .run();
    const requestBody = JSON.parse(
      JSON.stringify(body).replace('OWNER_ROLE_ID', ownerRole?.id ?? ''),
    );
    const beforeUsers = await context.dependencies.database
      .prepare('SELECT id, status FROM users ORDER BY id')
      .all();
    const beforeRoles = await context.dependencies.database
      .prepare(
        'SELECT user_id, role_id, status FROM user_roles ORDER BY user_id, role_id',
      )
      .all();
    const beforeChannels = await context.dependencies.database
      .prepare(
        'SELECT user_id, channel_id FROM user_channels ORDER BY user_id, channel_id',
      )
      .all();
    const response = await jsonRequest(
      context.app,
      `/api/tenants/example-corp/users/${owner?.id}`,
      'PUT',
      requestBody,
      cookie,
    );
    expect(response.status).toBe(400);
    const afterUsers = await context.dependencies.database
      .prepare('SELECT id, status FROM users ORDER BY id')
      .all();
    const afterRoles = await context.dependencies.database
      .prepare(
        'SELECT user_id, role_id, status FROM user_roles ORDER BY user_id, role_id',
      )
      .all();
    const afterChannels = await context.dependencies.database
      .prepare(
        'SELECT user_id, channel_id FROM user_channels ORDER BY user_id, channel_id',
      )
      .all();
    expect(afterUsers.results).toEqual(beforeUsers.results);
    expect(afterRoles.results).toEqual(beforeRoles.results);
    expect(afterChannels.results).toEqual(beforeChannels.results);
  });
});
