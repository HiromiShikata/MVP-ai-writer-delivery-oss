import { describe, expect, it, vi } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const post = (body: unknown, cookie: string) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify(body),
});

const setUp = async () => {
  const context = await createTestingApp();
  const cookie = await signIn(
    context.app,
    initialAccounts.owner.email,
    initialAccounts.owner.password,
  );
  const writer = await context.app.request(
    '/api/tenants/example-corp/writers',
    post({ name: '試験 ライター', persona: '展示会を取材する' }, cookie),
  );
  const channel = await context.app.request(
    '/api/tenants/example-corp/delivery-channels',
    post({ name: '配信', readerDescription: '読者' }, cookie),
  );
  const tenant = await context.dependencies.database
    .prepare('SELECT id FROM tenants WHERE slug=?')
    .bind('example-corp')
    .first<{ id: string }>();
  return {
    ...context,
    cookie,
    tenantId: tenant!.id,
    writerId: ((await writer.json()) as { id: string }).id,
    channelId: ((await channel.json()) as { id: string }).id,
  };
};

const countRows = async (
  database: Awaited<ReturnType<typeof setUp>>['dependencies']['database'],
  sql: string,
  ...values: string[]
) => {
  const result = await database
    .prepare(sql)
    .bind(...values)
    .first<{ count: number }>();
  return Number(result?.count ?? 0);
};

describe('series article count limit', () => {
  it.each([0, 11, 1.5, '3', null])(
    'rejects articleCount %p at save time without storing the series',
    async (articleCount) => {
      const context = await setUp();
      const response = await context.app.request(
        '/api/tenants/example-corp/series',
        post(
          {
            writerId: context.writerId,
            title: '連載',
            purpose: '確認',
            articleCount,
            deliveryChannelIds: [context.channelId],
          },
          context.cookie,
        ),
      );
      expect(response.status).toBe(400);
      expect(
        await countRows(
          context.dependencies.database,
          'SELECT COUNT(*) AS count FROM series WHERE tenant_id=?',
          context.tenantId,
        ),
      ).toBe(0);
    },
  );

  it('rejects a non-array deliveryChannelIds with 400 instead of failing', async () => {
    const context = await setUp();
    const response = await context.app.request(
      '/api/tenants/example-corp/series',
      post(
        {
          writerId: context.writerId,
          title: '連載',
          purpose: '確認',
          articleCount: 2,
          deliveryChannelIds: context.channelId,
        },
        context.cookie,
      ),
    );
    expect(response.status).toBe(400);
  });

  it('still accepts articleCount 10 at the upper bound', async () => {
    const context = await setUp();
    const response = await context.app.request(
      '/api/tenants/example-corp/series',
      post(
        {
          writerId: context.writerId,
          title: '連載',
          purpose: '確認',
          articleCount: 10,
          deliveryChannelIds: [context.channelId],
        },
        context.cookie,
      ),
    );
    expect(response.status).toBe(201);
  });

  it('does not plan a stored series whose article count is out of range, and still plans a valid one', async () => {
    const context = await setUp();
    const database = context.dependencies.database;
    await database
      .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'a-oversized-series',
        context.tenantId,
        context.writerId,
        '超過',
        '確認',
        1000,
        'writing',
        null,
        null,
      )
      .run();
    await database
      .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'b-valid-series',
        context.tenantId,
        context.writerId,
        '正常',
        '確認',
        2,
        'writing',
        null,
        null,
      )
      .run();
    await database
      .prepare('INSERT INTO series_channels VALUES (?,?)')
      .bind('a-oversized-series', context.channelId)
      .run();
    await database
      .prepare('INSERT INTO series_channels VALUES (?,?)')
      .bind('b-valid-series', context.channelId)
      .run();

    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await runScheduledTasks(context.dependencies);

    expect(
      await countRows(
        database,
        'SELECT COUNT(*) AS count FROM episodes WHERE series_id=?',
        'a-oversized-series',
      ),
    ).toBe(0);
    expect(
      await database
        .prepare('SELECT plan_status FROM series WHERE id=?')
        .bind('a-oversized-series')
        .first<{ plan_status: string }>(),
    ).toEqual({ plan_status: 'failed' });
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('"seriesId":"a-oversized-series"'),
    );
    consoleError.mockRestore();
    expect(
      await database
        .prepare('SELECT plan_status FROM series WHERE id=?')
        .bind('b-valid-series')
        .first<{ plan_status: string }>(),
    ).toEqual({ plan_status: 'awaitingApproval' });
  });

  it('does not create articles for an approved stored series whose article count is out of range', async () => {
    const context = await setUp();
    const database = context.dependencies.database;
    await database
      .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'approved-oversized-series',
        context.tenantId,
        context.writerId,
        '超過',
        '確認',
        1000,
        'approved',
        null,
        null,
      )
      .run();

    await runScheduledTasks(context.dependencies);

    expect(
      await countRows(
        database,
        'SELECT COUNT(*) AS count FROM articles WHERE series_id=?',
        'approved-oversized-series',
      ),
    ).toBe(0);
    expect(
      await database
        .prepare('SELECT plan_status FROM series WHERE id=?')
        .bind('approved-oversized-series')
        .first<{ plan_status: string }>(),
    ).toEqual({ plan_status: 'failed' });
  });

  it('does not write or revise articles of an approved stored series whose article count is out of range', async () => {
    const context = await setUp();
    const database = context.dependencies.database;
    await database
      .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'approved-oversized-with-article',
        context.tenantId,
        context.writerId,
        '超過',
        '確認',
        1000,
        'approved',
        null,
        null,
      )
      .run();
    await database
      .prepare('INSERT INTO articles VALUES (?,?,?,?,?,?)')
      .bind(
        'oversized-article',
        'approved-oversized-with-article',
        context.writerId,
        1,
        '確認',
        'reviewing',
      )
      .run();

    await runScheduledTasks(context.dependencies);

    expect(
      context.languageModel.requests.filter(
        (request) => request.schemaName === 'article',
      ),
    ).toEqual([]);
  });
});
