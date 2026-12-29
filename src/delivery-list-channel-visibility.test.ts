import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

type DeliveryListItem = { deliveryId: string; articleTitle: string };

describe('tenant delivery list respects channel visibility', () => {
  it('lists only deliveries of channels the member can see, and counts only those', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const tenant = await database
      .prepare('SELECT id FROM tenants WHERE slug=?')
      .bind('example-corp')
      .first<{ id: string }>();
    const tenantId = String(tenant?.id);
    const memberRoleId = 'delivery-visibility-member-role';
    const memberUserId = 'delivery-visibility-member';
    await database.batch([
      database
        .prepare('INSERT INTO roles VALUES (?,?,?,?,0)')
        .bind(
          memberRoleId,
          tenantId,
          'Delivery visibility member',
          JSON.stringify(['seriesArticleView']),
        ),
      database
        .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
        .bind(
          memberUserId,
          'delivery-visibility-member@example-corp.invalid',
          'Delivery visibility member',
          'unused-hash',
          'active',
        ),
      database
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind(memberUserId, memberRoleId, 'active'),
      database
        .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
        .bind('visible-channel', tenantId, 'Visible channel', 'reader'),
      database
        .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
        .bind('hidden-channel', tenantId, 'Hidden channel', 'reader'),
      database
        .prepare('INSERT INTO user_channels VALUES (?,?)')
        .bind(memberUserId, 'visible-channel'),
      database
        .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'visibility-series',
          tenantId,
          'visibility-writer',
          'Visibility series',
          'purpose',
          1,
          'approved',
          null,
          null,
        ),
      database
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind('visibility-series', 'visible-channel'),
      database
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind('visibility-series', 'hidden-channel'),
      database
        .prepare('INSERT INTO articles VALUES (?,?,?,?,?,?)')
        .bind(
          'visibility-article',
          'visibility-series',
          'visibility-writer',
          1,
          'aim',
          'approved',
        ),
      database
        .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'visibility-revision',
          'visibility-article',
          1,
          'Title for the visible channel',
          'body',
          '[]',
          null,
          null,
          null,
        ),
      database
        .prepare(
          'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status) VALUES (?,?,?,?,?)',
        )
        .bind(
          'visible-delivery',
          'visibility-article',
          'visible-channel',
          '2027-01-01T00:00:00.000Z',
          'scheduled',
        ),
      database
        .prepare('INSERT INTO articles VALUES (?,?,?,?,?,?)')
        .bind(
          'hidden-article',
          'visibility-series',
          'visibility-writer',
          2,
          'aim',
          'approved',
        ),
      database
        .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'hidden-revision',
          'hidden-article',
          1,
          'Title for the hidden channel',
          'body',
          '[]',
          null,
          null,
          null,
        ),
      database
        .prepare(
          'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status) VALUES (?,?,?,?,?)',
        )
        .bind(
          'hidden-delivery',
          'hidden-article',
          'hidden-channel',
          '2027-01-02T00:00:00.000Z',
          'scheduled',
        ),
    ]);
    const memberSession = 'delivery-visibility-session';
    await database
      .prepare('INSERT INTO sessions VALUES (?,?,?)')
      .bind(memberSession, memberUserId, '2099-01-01T00:00:00.000Z')
      .run();

    const memberResponse = await context.app.request(
      '/api/tenants/example-corp/deliveries',
      { headers: { Cookie: `session=${memberSession}` } },
    );
    const memberBody = (await memberResponse.json()) as {
      items: DeliveryListItem[];
      total: number;
    };

    expect(memberResponse.status).toBe(200);
    expect(memberBody.items.map((item) => item.deliveryId)).toEqual([
      'visible-delivery',
    ]);
    expect(memberBody.total).toBe(1);
    expect(JSON.stringify(memberBody)).not.toContain(
      'Title for the hidden channel',
    );

    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const ownerResponse = await context.app.request(
      '/api/tenants/example-corp/deliveries',
      { headers: { Cookie: ownerCookie } },
    );
    const ownerBody = (await ownerResponse.json()) as { total: number };
    expect(ownerBody.total).toBe(2);
  });
});
