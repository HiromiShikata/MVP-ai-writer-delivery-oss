import { describe, expect, it } from 'vitest';
import type { AppDependencies, createApp } from './createApp';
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

type Application = ReturnType<typeof createApp>;
type Database = AppDependencies['database'];

const tenantSlug = initialAccounts.tenant.slug;
const approvedAt = '2026-12-20T00:00:00.000Z';

async function seedDelivery(
  database: Database,
  input: { tenantId: string; suffix: string; status: string },
): Promise<string> {
  const deliveryId = `delivery-${input.suffix}`;
  const channelId = `channel-${input.suffix}`;
  const seriesId = `series-${input.suffix}`;
  const articleId = `article-${input.suffix}`;
  const revisionId = `revision-${input.suffix}`;
  await database.batch([
    database
      .prepare(
        'INSERT INTO delivery_channels (id,tenant_id,name,reader_description) VALUES (?,?,?,?)',
      )
      .bind(channelId, input.tenantId, '取り消し試験配信', '試験読者'),
    database
      .prepare(
        'INSERT INTO series (id,tenant_id,writer_id,title,purpose,article_count,plan_status,plan_approved_by,plan_approved_at) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        seriesId,
        input.tenantId,
        'writer-cancel',
        '取り消し試験連載',
        '配信取り消しの試験',
        1,
        'approved',
        'approver-owner',
        approvedAt,
      ),
    database
      .prepare(
        'INSERT INTO series_channels (series_id,channel_id) VALUES (?,?)',
      )
      .bind(seriesId, channelId),
    database
      .prepare(
        'INSERT INTO articles (id,series_id,writer_id,sequence,aim,status) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        articleId,
        seriesId,
        'writer-cancel',
        1,
        '配信取り消しの試験',
        'approved',
      ),
    database
      .prepare(
        'INSERT INTO revisions (id,article_id,number,title,body,evidences,created_by,approved_by,approved_at) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        revisionId,
        articleId,
        1,
        '取り消し試験記事',
        '試験本文',
        '[]',
        'writer-cancel',
        'approver-owner',
        approvedAt,
      ),
    database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        deliveryId,
        articleId,
        channelId,
        '2027-01-10T00:00:00.000Z',
        input.status,
        revisionId,
      ),
  ]);
  return deliveryId;
}

async function readDeliveryStatus(
  database: Database,
  deliveryId: string,
): Promise<string | undefined> {
  const row = await database
    .prepare('SELECT status FROM deliveries WHERE id=?')
    .bind(deliveryId)
    .first<{ status: string }>();
  return row?.status;
}

async function readApproval(database: Database, deliveryId: string) {
  return database
    .prepare(
      'SELECT r.approved_by,r.approved_at FROM deliveries d JOIN revisions r ON r.id=d.sent_revision_id WHERE d.id=?',
    )
    .bind(deliveryId)
    .first<{ approved_by: string; approved_at: string }>();
}

async function requestDeliveryStatus(
  app: Application,
  slug: string,
  deliveryId: string,
  body: unknown,
  cookie: string,
): Promise<Response> {
  return app.request(`/api/tenants/${slug}/deliveries/${deliveryId}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });
}

async function tenantIdOf(database: Database): Promise<string> {
  const tenant = await database
    .prepare('SELECT id FROM tenants WHERE slug=?')
    .bind(tenantSlug)
    .first<{ id: string }>();
  return String(tenant?.id);
}

type Fixture = {
  snapshot?: DatabaseSnapshot;
  deliveryIds: Record<string, string>;
};

const prepareFixture = (
  seed: (database: Database) => Promise<Record<string, string>>,
): Fixture => {
  const fixture: Fixture = { deliveryIds: {} };
  registerPreparationHooks(
    createPreparation([
      async () => {
        const context = await createTestingApp();
        fixture.deliveryIds = await seed(context.dependencies.database);
        fixture.snapshot = await captureDatabaseSnapshot(
          context.dependencies.database,
        );
      },
    ]),
  );
  return fixture;
};

const cancellationCases = [
  { status: 'scheduled', outcome: 'success', storedAfter: 'canceled' },
  { status: 'canceled', outcome: 'success', storedAfter: 'canceled' },
  { status: 'sent', outcome: 409, storedAfter: 'sent' },
  { status: 'sending', outcome: 409, storedAfter: 'sending' },
  { status: 'failed', outcome: 409, storedAfter: 'failed' },
  { status: 'onHold', outcome: 'success', storedAfter: 'canceled' },
] as const;

const cancellationFixture = prepareFixture(async (database) => {
  const tenantId = await tenantIdOf(database);
  const deliveryIds: Record<string, string> = {};
  for (const testCase of cancellationCases) {
    deliveryIds[testCase.status] = await seedDelivery(database, {
      tenantId,
      suffix: testCase.status.toLowerCase(),
      status: testCase.status,
    });
  }
  return deliveryIds;
});

const badBodyCases = [
  { label: 'empty object', body: {}, key: 'empty' },
  {
    label: 'unknown status value',
    body: { status: 'exploded' },
    key: 'unknown',
  },
  { label: 'non-string status', body: { status: 42 }, key: 'non-string' },
] as const;

const badBodyFixture = prepareFixture(async (database) => {
  const tenantId = await tenantIdOf(database);
  const deliveryIds: Record<string, string> = {};
  for (const badBodyCase of badBodyCases) {
    deliveryIds[badBodyCase.key] = await seedDelivery(database, {
      tenantId,
      suffix: `bad-body-${badBodyCase.key}`,
      status: 'scheduled',
    });
  }
  return deliveryIds;
});

const otherTenantFixture = prepareFixture(async (database) => {
  const ownTenantId = await tenantIdOf(database);
  await database
    .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
    .bind('tenant-other', '他社テナント', 'other-tenant', 'active')
    .run();
  return {
    own: await seedDelivery(database, {
      tenantId: ownTenantId,
      suffix: 'own',
      status: 'scheduled',
    }),
    other: await seedDelivery(database, {
      tenantId: 'tenant-other',
      suffix: 'other',
      status: 'scheduled',
    }),
  };
});

describe('delivery cancellation', () => {
  it('cancels only scheduled deliveries, accepts canceled as already reached, and refuses every other status without changing approval', async () => {
    const context = await createTestingApp({
      databaseSnapshot: cancellationFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const database = context.dependencies.database;

    const results: Array<{
      status: string;
      outcome: unknown;
      storedAfter: string | undefined;
      approvalAfter: unknown;
    }> = [];
    for (const testCase of cancellationCases) {
      const deliveryId = cancellationFixture.deliveryIds[testCase.status];
      const response = await requestDeliveryStatus(
        context.app,
        tenantSlug,
        deliveryId,
        { status: 'canceled' },
        cookie,
      );
      results.push({
        status: testCase.status,
        outcome: response.ok ? 'success' : response.status,
        storedAfter: await readDeliveryStatus(database, deliveryId),
        approvalAfter: await readApproval(database, deliveryId),
      });
    }

    expect(results).toEqual(
      cancellationCases.map((testCase) => ({
        status: testCase.status,
        outcome: testCase.outcome,
        storedAfter: testCase.storedAfter,
        approvalAfter: {
          approved_by: 'approver-owner',
          approved_at: approvedAt,
        },
      })),
    );
  });

  it.each(badBodyCases)(
    'rejects a bad request body ($label) with 400 and keeps the delivery scheduled',
    async ({ body, key }) => {
      const context = await createTestingApp({
        databaseSnapshot: badBodyFixture.snapshot,
      });
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const database = context.dependencies.database;
      const deliveryId = badBodyFixture.deliveryIds[key];

      const response = await requestDeliveryStatus(
        context.app,
        tenantSlug,
        deliveryId,
        body,
        cookie,
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: 'invalidRequest', message: expect.any(String) },
      });
      expect(await readDeliveryStatus(database, deliveryId)).toBe('scheduled');
    },
  );

  it('returns 404 for an unknown delivery id', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );

    const response = await requestDeliveryStatus(
      context.app,
      tenantSlug,
      'delivery-does-not-exist',
      { status: 'canceled' },
      cookie,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: 'notFound', message: expect.any(String) },
    });
  });

  it("does not change another tenant's delivery through this tenant's path", async () => {
    const context = await createTestingApp({
      databaseSnapshot: otherTenantFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const database = context.dependencies.database;
    const ownDeliveryId = otherTenantFixture.deliveryIds.own;
    const otherDeliveryId = otherTenantFixture.deliveryIds.other;

    const ownResponse = await requestDeliveryStatus(
      context.app,
      tenantSlug,
      ownDeliveryId,
      { status: 'canceled' },
      cookie,
    );
    expect(ownResponse.ok).toBe(true);
    expect(await readDeliveryStatus(database, ownDeliveryId)).toBe('canceled');

    const otherResponse = await requestDeliveryStatus(
      context.app,
      tenantSlug,
      otherDeliveryId,
      { status: 'canceled' },
      cookie,
    );
    expect(otherResponse.status).toBe(404);
    expect(await readDeliveryStatus(database, otherDeliveryId)).toBe(
      'scheduled',
    );
  });
});
