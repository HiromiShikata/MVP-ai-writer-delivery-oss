import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

type ReviewBody = {
  reviews: { deliveryChannelId: string }[];
};

describe('series and review access respects channel assignment', () => {
  it('refuses plan approval, series creation on an unassigned channel, and hides reviews of unassigned channels', async () => {
    const context = await createTestingApp();
    const database = context.dependencies.database;
    const tenant = await database
      .prepare('SELECT id FROM tenants WHERE slug=?')
      .bind('example-corp')
      .first<{ id: string }>();
    const tenantId = String(tenant?.id);
    const memberRoleId = 'scope-member-role';
    const memberUserId = 'scope-member';
    await database.batch([
      database
        .prepare('INSERT INTO roles VALUES (?,?,?,?,0)')
        .bind(
          memberRoleId,
          tenantId,
          'Scope member',
          JSON.stringify(['seriesArticleView', 'seriesArticleEdit']),
        ),
      database
        .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
        .bind(
          memberUserId,
          'scope-member@example-corp.invalid',
          'Scope member',
          'unused-hash',
          'active',
        ),
      database
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind(memberUserId, memberRoleId, 'active'),
      database
        .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
        .bind('scope-visible-channel', tenantId, 'Visible channel', 'reader'),
      database
        .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
        .bind('scope-hidden-channel', tenantId, 'Hidden channel', 'reader'),
      database
        .prepare('INSERT INTO user_channels VALUES (?,?)')
        .bind(memberUserId, 'scope-visible-channel'),
      database
        .prepare('INSERT INTO writers VALUES (?,?,?,?)')
        .bind('scope-writer', tenantId, 'Scope writer', 'persona'),
      database
        .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'scope-series',
          tenantId,
          'scope-writer',
          'Scope series',
          'purpose',
          2,
          'awaitingApproval',
          null,
          null,
        ),
      database
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind('scope-series', 'scope-hidden-channel'),
      database
        .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'scope-series-mixed',
          tenantId,
          'scope-writer',
          'Mixed series',
          'purpose',
          1,
          'approved',
          null,
          null,
        ),
      database
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind('scope-series-mixed', 'scope-visible-channel'),
      database
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind('scope-series-mixed', 'scope-hidden-channel'),
      database
        .prepare('INSERT INTO articles VALUES (?,?,?,?,?,?)')
        .bind(
          'scope-article',
          'scope-series-mixed',
          'scope-writer',
          1,
          'aim',
          'approved',
        ),
      database
        .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(
          'scope-revision',
          'scope-article',
          1,
          'Scope title',
          'body',
          '[]',
          null,
          null,
          null,
        ),
      database
        .prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?)')
        .bind(
          'scope-review-visible',
          'scope-revision',
          'scope-reviewer',
          'scope-visible-channel',
          '[]',
          'pass',
        ),
      database
        .prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?)')
        .bind(
          'scope-review-hidden',
          'scope-revision',
          'scope-reviewer',
          'scope-hidden-channel',
          '[]',
          'fail',
        ),
    ]);
    const memberSession = 'scope-member-session';
    await database
      .prepare('INSERT INTO sessions VALUES (?,?,?)')
      .bind(memberSession, memberUserId, '2099-01-01T00:00:00.000Z')
      .run();
    const memberCookie = `session=${memberSession}`;

    const approval = await context.app.request(
      '/api/tenants/example-corp/series/scope-series/plan-approval',
      { method: 'PUT', headers: { Cookie: memberCookie } },
    );
    expect(approval.status).toBe(404);
    const planStatus = await database
      .prepare('SELECT plan_status FROM series WHERE id=?')
      .bind('scope-series')
      .first<{ plan_status: string }>();
    expect(planStatus?.plan_status).toBe('awaitingApproval');

    const created = await context.app.request(
      '/api/tenants/example-corp/series',
      {
        method: 'POST',
        headers: { Cookie: memberCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writerId: 'scope-writer',
          title: 'Created on hidden channel',
          purpose: 'purpose',
          articleCount: 1,
          deliveryChannelIds: ['scope-hidden-channel'],
        }),
      },
    );
    expect(created.status).toBe(404);
    const createdRows = await database
      .prepare(
        "SELECT COUNT(*) AS count FROM series WHERE title='Created on hidden channel'",
      )
      .first<{ count: number }>();
    expect(createdRows?.count).toBe(0);

    const article = await context.app.request(
      '/api/tenants/example-corp/articles/scope-article',
      { headers: { Cookie: memberCookie } },
    );
    expect(article.status).toBe(200);
    const articleBody = (await article.json()) as ReviewBody;
    expect(articleBody.reviews.map((r) => r.deliveryChannelId)).toEqual([
      'scope-visible-channel',
    ]);
    expect(JSON.stringify(articleBody)).not.toContain('scope-hidden-channel');

    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const ownerApproval = await context.app.request(
      '/api/tenants/example-corp/series/scope-series/plan-approval',
      { method: 'PUT', headers: { Cookie: ownerCookie } },
    );
    expect(ownerApproval.status).toBe(200);
  });
});
