import { describe, expect, it } from 'vitest';
import { permissionCodes } from './shared/apiContract';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

describe.each([false, true])(
  'feature flag gates with webOperationMenusEnabled=%s',
  (menusEnabled) => {
    it('answers the writer GET in the shape of this flag', async () => {
      const context = await createTestingApp({
        webOperationMenusEnabled: menusEnabled,
      });
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const created = await context.app.request(
        '/api/tenants/example-corp/writers',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            name: '架空制作テストライター',
            persona: '展示会の学びを伝える',
          }),
        },
      );
      const writer = (await created.json()) as { id: string };
      await context.dependencies.database
        .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
        .bind('guide-draft', writer.id, 1, '[]', 'draft')
        .run();
      const response = await context.app.request(
        `/api/tenants/example-corp/writers/${writer.id}`,
        {
          headers: { Cookie: cookie },
        },
      );
      const body = (await response.json()) as Record<string, unknown> & {
        styleGuides: Array<Record<string, unknown>>;
      };
      if (menusEnabled) {
        expect(body).not.toHaveProperty('styleGuideJob');
        expect(body.styleGuides[0]).toHaveProperty('styleGuideJob', null);
      } else {
        expect(body).toHaveProperty('styleGuideJob', null);
        expect(body.styleGuides[0]).not.toHaveProperty('styleGuideJob');
      }
    });

    it('answers the owner alias and the owner role with the correct shape', async () => {
      const context = await createTestingApp({
        webOperationMenusEnabled: menusEnabled,
      });
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const alias = await context.app.request(
        '/api/tenants/example-corp/roles/owner',
        { headers: { Cookie: cookie } },
      );
      expect(alias.status).toBe(menusEnabled ? 200 : 404);
      const ownerRole = await context.app.request(
        '/api/tenants/example-corp/roles/owner-role',
        { headers: { Cookie: cookie } },
      );
      expect(ownerRole.status).toBe(200);
      const role = (await ownerRole.json()) as Record<string, unknown> & {
        permissions: unknown;
      };
      expect(role.permissions).toEqual(expect.arrayContaining(permissionCodes));
      expect(role.permissions).toHaveLength(permissionCodes.length);
      if (menusEnabled) {
        expect(role).toHaveProperty('tenantId', expect.any(String));
        expect(typeof role.fixed).toBe('boolean');
      } else {
        expect(role).toHaveProperty('tenant_id', expect.any(String));
        expect(role).not.toHaveProperty('tenantId');
        expect(typeof role.fixed).toBe('number');
      }
    });

    it('refuses the delivery status write before validation only with the flag off', async () => {
      const context = await createTestingApp({
        webOperationMenusEnabled: menusEnabled,
      });
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const response = await context.app.request(
        '/api/tenants/example-corp/deliveries/missing/status',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({}),
        },
      );
      expect(response.status).toBe(menusEnabled ? 400 : 404);
    });
  },
);
