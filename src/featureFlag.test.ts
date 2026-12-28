import { describe, expect, it } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const requestJson = (
  app: ReturnType<typeof import('./createApp').createApp>,
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
) =>
  app.request(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(method === 'GET' || method === 'HEAD'
      ? {}
      : { body: JSON.stringify(body) }),
  });

describe('article delivery feature flag', () => {
  it('keeps the complete article delivery path available when enabled', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: true,
      httpResponses: [new Response('{}', { status: 201 })],
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const writer = await requestJson(
      context.app,
      '/api/tenants/example-corp/writers',
      'POST',
      { name: '試験 ライター', persona: '展示会を取材する' },
      cookie,
    );
    const reviewer = await requestJson(
      context.app,
      '/api/tenants/example-corp/reviewers',
      'POST',
      { name: '試験 レビュアー', viewpoint: '読者', instruction: '厳密に確認' },
      cookie,
    );
    const material = await requestJson(
      context.app,
      '/api/tenants/example-corp/source-materials',
      'POST',
      {
        kind: 'exhibition',
        title: 'Example Event 2026',
        source: '試験資料',
        body: 'Example article body',
      },
      cookie,
    );
    const channel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '展示会配信', readerDescription: '展示会読者' },
      cookie,
    );
    expect(
      [writer, reviewer, material, channel].every(
        (response) => response.status >= 200 && response.status < 300,
      ),
    ).toBe(true);
    const writerId = (await writer.json()).id as string;
    const channelId = (await channel.json()).id as string;
    const series = await requestJson(
      context.app,
      '/api/tenants/example-corp/series',
      'POST',
      {
        writerId,
        title: '展示会レポート',
        purpose: '価値を伝える',
        articleCount: 1,
        deliveryChannelIds: [channelId],
      },
      cookie,
    );
    expect(series.status).toBe(201);
    const seriesId = (await series.json()).id as string;
    await runScheduledTasks(context.dependencies);
    expect(
      (
        await requestJson(
          context.app,
          `/api/tenants/example-corp/series/${seriesId}/plan-approval`,
          'PUT',
          {},
          cookie,
        )
      ).status,
    ).toBe(200);
    await runScheduledTasks(context.dependencies);
    const articles = await context.app.request(
      '/api/tenants/example-corp/articles',
      { headers: { Cookie: cookie } },
    );
    const articleId = (await articles.json()).items[0].id as string;
    const approval = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      cookie,
    );
    expect(approval.status).toBe(204);
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: 'DELIVERY_TEST_SECRET',
      },
      cookie,
    );
    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      cookie,
    );
    expect(delivery.status).toBe(201);
    const deliveryId = (await delivery.json()).id as string;
    await runScheduledTasks(context.dependencies);
    expect(context.httpClient.requests).toHaveLength(1);
    const storedDelivery = await context.dependencies.database
      .prepare('SELECT status FROM deliveries WHERE id=?')
      .bind(deliveryId)
      .first<{ status: string }>();
    expect(storedDelivery?.status).toBe('sent');
  });

  it('makes every product API entry point unreachable and leaves delivery work unchanged when disabled', async () => {
    const context = await createTestingApp({ articleDeliveryEnabled: false });
    const apiRequests = [
      [
        '/api/session',
        'POST',
        {
          email: initialAccounts.owner.email,
          password: initialAccounts.owner.password,
        },
      ],
      ['/api/session', 'GET', {}],
      ['/api/session', 'DELETE', {}],
      [
        '/api/password-reset-requests',
        'POST',
        {
          email: initialAccounts.owner.email,
        },
      ],
      [
        '/api/password-resets',
        'POST',
        {
          token: 'invalid-token',
          password: 'FixtureNewOwnerPassword2026!',
        },
      ],
      ['/api/invitations/token', 'GET', {}],
      [
        '/api/invitations/token/acceptance',
        'POST',
        {
          name: '試験 執筆者',
          password: 'FixtureWriterPassword2026!',
        },
      ],
      ['/api/admin/tenants', 'GET', {}],
      [
        '/api/admin/tenants',
        'POST',
        {
          name: '試験 第二テナント',
          slug: 'second-tenant',
        },
      ],
      ['/api/tenants/example-corp/series', 'GET', {}],
      ['/api/tenants/example-corp/series', 'POST', {}],
      ['/api/delivery-integration/deliveries', 'GET', {}],
    ] as const;
    const responses = await Promise.all(
      apiRequests.map(([path, method, body]) =>
        requestJson(context.app, path, method, body),
      ),
    );
    expect(
      responses.map((response, index) => ({
        method: apiRequests[index][1],
        path: apiRequests[index][0],
        status: response.status,
      })),
    ).toEqual(
      apiRequests.map(([path, method]) => ({ method, path, status: 404 })),
    );
    await context.dependencies.database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status) VALUES (?,?,?,?,?)',
      )
      .bind(
        'delivery-flag-off',
        'article-flag-off',
        'channel-flag-off',
        '2026-12-24T00:00:00.000Z',
        'scheduled',
      )
      .run();
    await runScheduledTasks(context.dependencies);
    const storedDelivery = await context.dependencies.database
      .prepare('SELECT status FROM deliveries WHERE id=?')
      .bind('delivery-flag-off')
      .first<{ status: string }>();
    expect(storedDelivery?.status).toBe('scheduled');
    expect(context.httpClient.requests).toHaveLength(0);
  });
});
