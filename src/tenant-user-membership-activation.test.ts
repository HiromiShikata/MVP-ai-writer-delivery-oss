import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

describe('tenant user membership activation', () => {
  it('does not reactivate the global user status of a user who belongs to another tenant', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const tenant = await database
      .prepare('SELECT id FROM tenants WHERE slug=?')
      .bind('example-corp')
      .first<{ id: string }>();
    const ownRole = await database
      .prepare('SELECT id FROM roles WHERE tenant_id=? LIMIT 1')
      .bind(tenant!.id)
      .first<{ id: string }>();
    await database
      .prepare(
        'INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)',
      )
      .bind('second-tenant-id', '別テナント', 'second-corp', 'active')
      .run();
    await database
      .prepare(
        'INSERT INTO roles (id,tenant_id,name,permissions,fixed) VALUES (?,?,?,?,?)',
      )
      .bind('second-role-id', 'second-tenant-id', '別ロール', '[]', 0)
      .run();
    await database
      .prepare(
        'INSERT INTO users (id,email,name,password_hash,status) VALUES (?,?,?,?,?)',
      )
      .bind(
        'target-user-id',
        'target@example.test',
        '試験 対象',
        'unused-password-hash',
        'disabled',
      )
      .run();
    await database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind('target-user-id', ownRole!.id, 'disabled')
      .run();
    await database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind('target-user-id', 'second-role-id', 'active')
      .run();

    const response = await context.app.request(
      '/api/tenants/example-corp/users/target-user-id',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          roleIds: [ownRole!.id],
          deliveryChannelIds: [],
          status: 'active',
        }),
      },
    );
    expect(response.status).toBe(200);

    expect(
      await database
        .prepare('SELECT status FROM users WHERE id=?')
        .bind('target-user-id')
        .first<{ status: string }>(),
    ).toEqual({ status: 'disabled' });
    expect(
      await database
        .prepare('SELECT status FROM user_roles WHERE user_id=? AND role_id=?')
        .bind('target-user-id', ownRole!.id)
        .first<{ status: string }>(),
    ).toEqual({ status: 'active' });
  });
});
