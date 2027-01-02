import { describe, expect, it } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
import { createTestingApp, initialAccounts, signIn } from './testing/app';
import {
  createPreparation,
  registerPreparationHooks,
} from './testing/preparation';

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

const need = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('preparation value is missing');
  return value;
};

describe('article delivery feature flag', () => {
  it.each([
    ['self-signup off, account security off', false, false],
    ['self-signup on, account security off', true, false],
    ['self-signup off, account security on', false, true],
    ['self-signup on, account security on', true, true],
  ])(
    'keeps session and second-step reachability independent of article delivery for %s',
    async (
      _label,
      selfSignupEnabled,
      accountSecurityEnabled,
    ) => {
      const context = await createTestingApp({
        articleDeliveryEnabled: false,
        selfSignupEnabled,
        accountSecurityEnabled,
      });
      const session = await requestJson(
        context.app,
        '/api/session',
        'POST',
        {
          email: initialAccounts.owner.email,
          password: initialAccounts.owner.password,
        },
      );
      expect(session.status).toBe(selfSignupEnabled ? 200 : 404);

      const secondStep = await requestJson(
        context.app,
        '/api/session/totp',
        'POST',
        { challengeToken: 'missing', code: '000000' },
      );
      if (selfSignupEnabled && accountSecurityEnabled)
        expect(secondStep.status).not.toBe(404);
      else expect(secondStep.status).toBe(404);
    },
  );

  describe('when enabled', () => {
    const flow: {
      context?: Awaited<ReturnType<typeof createTestingApp>>;
      cookie?: string;
      writerId?: string;
      channelId?: string;
      seriesId?: string;
      articleId?: string;
      deliveryId?: string;
    } = {};

    registerPreparationHooks(
      createPreparation([
        async () => {
          flow.context = await createTestingApp({
            articleDeliveryEnabled: true,
            httpResponses: [new Response('{}', { status: 201 })],
          });
          flow.cookie = await signIn(
            flow.context.app,
            initialAccounts.owner.email,
            initialAccounts.owner.password,
          );
        },
        async () => {
          const { app } = need(flow.context);
          const cookie = need(flow.cookie);
          const writer = await requestJson(
            app,
            '/api/tenants/example-corp/writers',
            'POST',
            { name: '試験 ライター', persona: '展示会を取材する' },
            cookie,
          );
          const reviewer = await requestJson(
            app,
            '/api/tenants/example-corp/reviewers',
            'POST',
            {
              name: '試験 レビュアー',
              viewpoint: '読者',
              instruction: '厳密に確認',
            },
            cookie,
          );
          const material = await requestJson(
            app,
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
            app,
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
          flow.writerId = (await writer.json()).id as string;
          flow.channelId = (await channel.json()).id as string;
        },
        async () => {
          const { app, dependencies } = need(flow.context);
          const cookie = need(flow.cookie);
          const series = await requestJson(
            app,
            '/api/tenants/example-corp/series',
            'POST',
            {
              writerId: need(flow.writerId),
              title: '展示会レポート',
              purpose: '価値を伝える',
              articleCount: 1,
              deliveryChannelIds: [need(flow.channelId)],
            },
            cookie,
          );
          expect(series.status).toBe(201);
          flow.seriesId = (await series.json()).id as string;
          await runScheduledTasks(dependencies);
        },
        async () => {
          const { app, dependencies } = need(flow.context);
          const cookie = need(flow.cookie);
          expect(
            (
              await requestJson(
                app,
                `/api/tenants/example-corp/series/${need(flow.seriesId)}/plan-approval`,
                'PUT',
                {},
                cookie,
              )
            ).status,
          ).toBe(200);
          await runScheduledTasks(dependencies);
          const articles = await app.request(
            '/api/tenants/example-corp/articles',
            { headers: { Cookie: cookie } },
          );
          flow.articleId = (await articles.json()).items[0].id as string;
        },
        async () => {
          const { app } = need(flow.context);
          const cookie = need(flow.cookie);
          const approval = await requestJson(
            app,
            `/api/tenants/example-corp/articles/${need(flow.articleId)}/approval`,
            'PUT',
            { revisionNumber: 1 },
            cookie,
          );
          expect(approval.status).toBe(204);
          await requestJson(
            app,
            `/api/tenants/example-corp/delivery-channels/${need(flow.channelId)}/integration`,
            'PUT',
            {
              mode: 'push',
              endpointUrl: 'https://delivery.example.test/articles',
              credentialReference: 'DELIVERY_TEST_SECRET',
            },
            cookie,
          );
        },
        async () => {
          const { app, dependencies } = need(flow.context);
          const cookie = need(flow.cookie);
          const delivery = await requestJson(
            app,
            `/api/tenants/example-corp/articles/${need(flow.articleId)}/deliveries`,
            'POST',
            {
              deliveryChannelId: need(flow.channelId),
              scheduledAt: '2026-12-24T00:00:00.000Z',
            },
            cookie,
          );
          expect(delivery.status).toBe(201);
          flow.deliveryId = (await delivery.json()).id as string;
          await runScheduledTasks(dependencies);
        },
      ]),
    );

    it('keeps the complete article delivery path available when enabled', async () => {
      const context = need(flow.context);
      expect(context.httpClient.requests).toHaveLength(1);
      const storedDelivery = await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(need(flow.deliveryId))
        .first<{ status: string }>();
      expect(storedDelivery?.status).toBe('sent');
    });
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
