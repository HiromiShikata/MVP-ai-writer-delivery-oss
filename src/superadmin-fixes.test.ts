import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';
import { hash } from './adapter/repository/D1InitialAccountBootstrap';

describe('user list API role names', () => {
  it('returns sorted role names for tenant and SuperAdmin user lists', async () => {
    const context = await createTestingApp();
    await context.dependencies.database
      .prepare('UPDATE users SET email=? WHERE email=?')
      .bind('mvp-owner@example-corp.invalid', initialAccounts.owner.email)
      .run();
    await context.dependencies.database
      .prepare('UPDATE users SET email=? WHERE email=?')
      .bind('sample.owner@example.net', initialAccounts.superAdmin.email)
      .run();
    const ownerCookie = await signIn(
      context.app,
      'mvp-owner@example-corp.invalid',
      initialAccounts.owner.password,
    );
    const superAdminCookie = await signIn(
      context.app,
      'sample.owner@example.net',
      initialAccounts.superAdmin.password,
    );
    const roles = await Promise.all(
      ['ライター', 'オーナー'].map(async (name) => {
        const response = await context.app.request(
          '/api/tenants/example-corp/roles',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Cookie: ownerCookie,
            },
            body: JSON.stringify({ name, permissions: ['seriesArticleView'] }),
          },
        );
        return (await response.json()) as { id: string };
      }),
    );
    await context.dependencies.database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        'mvp-member',
        'mvp-member@example-corp.invalid',
        '架空制作メンバー',
        'test-password-hash',
        'active',
      )
      .run();
    for (const role of roles)
      await context.dependencies.database
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind('mvp-member', role.id, 'active')
        .run();

    const tenantUsers = await context.app.request(
      '/api/tenants/example-corp/users',
      { headers: { Cookie: ownerCookie } },
    );
    const adminTenant = await context.app.request(
      '/api/admin/tenants/example-corp',
      { headers: { Cookie: superAdminCookie } },
    );
    const tenantUser = (
      (await tenantUsers.json()) as {
        items: { email: string; roleNames: string[] }[];
      }
    ).items.find((item) => item.email === 'mvp-member@example-corp.invalid');
    const adminUser = (
      (await adminTenant.json()) as {
        users: { email: string; roleNames: string[] }[];
      }
    ).users.find((item) => item.email === 'mvp-member@example-corp.invalid');
    expect(tenantUser).toMatchObject({
      email: 'mvp-member@example-corp.invalid',
      roleIds: expect.any(Array),
      deliveryChannelIds: expect.any(Array),
    });
    expect(adminUser).toMatchObject({
      email: 'mvp-member@example-corp.invalid',
      roleIds: expect.any(Array),
      deliveryChannelIds: expect.any(Array),
    });
    expect(tenantUser?.roleNames).toEqual(['オーナー', 'ライター']);
    expect(adminUser?.roleNames).toEqual(['オーナー', 'ライター']);
  });
});

describe('tenant membership status', () => {
  it('refuses disabled tenant access for existing and fresh sessions only in that tenant', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const tenantId = String(
      (
        await database
          .prepare('SELECT id FROM tenants WHERE slug=?')
          .bind('example-corp')
          .first()
      )?.id,
    );
    const secondTenantId = 'tenant-second';
    const memberId = 'mvp-member';
    const firstRoleId = 'role-first-member';
    const secondRoleId = 'role-second-member';
    await database.batch([
      database
        .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
        .bind(secondTenantId, '架空制作株式会社 検証', 'second', 'active'),
      database
        .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
        .bind(
          firstRoleId,
          tenantId,
          'ライター',
          JSON.stringify(['seriesArticleView', 'userManagement']),
          0,
        ),
      database
        .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
        .bind(
          secondRoleId,
          secondTenantId,
          '検証ライター',
          JSON.stringify(['seriesArticleView']),
          0,
        ),
      database
        .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
        .bind(
          memberId,
          'mvp-member@example-corp.invalid',
          '架空制作メンバー',
          await hash('FixtureMemberPassword2026!'),
          'active',
        ),
      database
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind(memberId, firstRoleId, 'active'),
      database
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind(memberId, secondRoleId, 'active'),
    ]);
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const issuedMemberCookie = await signIn(
      context.app,
      'mvp-member@example-corp.invalid',
      'FixtureMemberPassword2026!',
    );
    const update = await context.app.request(
      '/api/tenants/example-corp/users/mvp-member',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
        },
        body: JSON.stringify({
          roleIds: [firstRoleId],
          deliveryChannelIds: [],
          status: 'disabled',
        }),
      },
    );
    expect(update.status).toBe(200);
    expect(
      (
        await context.app.request('/api/tenants/example-corp/series', {
          headers: { Cookie: issuedMemberCookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await context.app.request('/api/tenants/second/series', {
          headers: { Cookie: issuedMemberCookie },
        })
      ).status,
    ).toBe(200);

    const freshMemberCookie = await signIn(
      context.app,
      'mvp-member@example-corp.invalid',
      'FixtureMemberPassword2026!',
    );
    expect(
      (
        await context.app.request('/api/tenants/example-corp/series', {
          headers: { Cookie: freshMemberCookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await context.app.request('/api/tenants/second/series', {
          headers: { Cookie: freshMemberCookie },
        })
      ).status,
    ).toBe(200);

    const restore = await context.app.request(
      '/api/tenants/example-corp/users/mvp-member',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
        },
        body: JSON.stringify({
          roleIds: [firstRoleId],
          deliveryChannelIds: [],
          status: 'active',
        }),
      },
    );
    expect(restore.status).toBe(200);
    expect(
      (
        await context.app.request('/api/tenants/example-corp/series', {
          headers: { Cookie: freshMemberCookie },
        })
      ).status,
    ).toBe(200);
  });
});
