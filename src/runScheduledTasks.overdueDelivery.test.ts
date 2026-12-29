import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { errorResponseSchema } from './shared/apiContract';
import { createArticlePreparation } from './testing/articlePreparation';
import {
  completePreparation,
  registerPreparationHooks,
} from './testing/preparation';
import { runScheduledTasks } from './runScheduledTasks';
import { createTestingApp } from './testing/app';

const requestJson = async (
  app: ReturnType<typeof import('./createApp').createApp>,
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
  extraHeaders: Record<string, string> = {},
) =>
  app.request(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
const expectSuccess = (response: Response) => {
  expect(response.status).toBeGreaterThanOrEqual(200);
  expect(response.status).toBeLessThan(300);
};
const expectError = async (response: Response, status: number) => {
  expect(response.status).toBe(status);
  errorResponseSchema.parse(await response.json());
};

const approvedArticle = createArticlePreparation(
  { reviewSeverities: [1] },
  {},
  { approveFirstRevision: true },
);

const createApprovedArticleContext = async (
  options: Parameters<typeof createTestingApp>[0] = {},
) => {
  await completePreparation(approvedArticle.preparation);
  const article = approvedArticle.prepared();
  const context = await createTestingApp({
    ...options,
    databaseSnapshot: article.snapshot,
  });
  return {
    ...context,
    cookie: article.cookie,
    channelId: article.channelId,
    seriesId: article.seriesId,
    articleId: article.articleId,
  };
};

describe('overdue scheduled deliveries', () => {
  registerPreparationHooks(approvedArticle.preparation);

  const saveIntegration = (
    context: Awaited<ReturnType<typeof createArticleContext>>,
    integration:
      | { mode: 'push'; endpointUrl: string; credentialReference: null }
      | { mode: 'pull'; endpointUrl: null; credentialReference: null },
  ) =>
    requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      integration,
      context.cookie,
    );

  const scheduleDelivery = (
    context: Awaited<ReturnType<typeof createArticleContext>>,
    scheduledAt: string,
  ) =>
    requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      { deliveryChannelId: context.channelId, scheduledAt },
      context.cookie,
    );

  const deliveryStatus = async (
    context: Awaited<ReturnType<typeof createArticleContext>>,
    deliveryId: string,
  ) =>
    (
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string }>()
    )?.status;

  const deliveryRow = async (
    context: Awaited<ReturnType<typeof createArticleContext>>,
    deliveryId: string,
  ) =>
    context.dependencies.database
      .prepare(
        'SELECT status,attempts,next_attempt_at FROM deliveries WHERE id=?',
      )
      .bind(deliveryId)
      .first<{
        status: string;
        attempts: number;
        next_attempt_at: string | null;
      }>();

  it('holds three overdue deliveries and sends none when a push integration is registered later', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    const first = await scheduleDelivery(context, '2026-12-24T00:00:00.000Z');
    expect(first.status).toBe(201);
    const firstId = (await first.json()).id as string;
    const revision = await context.dependencies.database
      .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
      .bind(context.articleId)
      .first<{ id: string }>();
    const extraIds = ['extra-1', 'extra-2'];
    for (const id of extraIds)
      await context.dependencies.database
        .prepare(
          'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
        )
        .bind(
          id,
          context.articleId,
          context.channelId,
          '2026-12-24T00:00:00.000Z',
          'scheduled',
          revision?.id,
        )
        .run();

    context.clock.advance(61);
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    await runScheduledTasks(context.dependencies);

    expect(context.httpClient.requests).toEqual([]);
    for (const id of [firstId, ...extraIds])
      expect(await deliveryStatus(context, id)).toBe('onHold');
  });

  it.each([
    [59, 'sent'],
    [60, 'sent'],
    [61, 'onHold'],
  ])(
    'after %i minutes past the scheduled time the push delivery becomes %s',
    async (minutesLate, expected) => {
      const context = await createApprovedArticleContext({
        reviewSeverities: [1],
      });
      expectSuccess(
        await saveIntegration(context, {
          mode: 'push',
          endpointUrl: 'https://delivery.example.test/articles',
          credentialReference: null,
        }),
      );
      const delivery = await scheduleDelivery(
        context,
        '2026-12-24T00:00:00.000Z',
      );
      const deliveryId = (await delivery.json()).id as string;

      context.clock.advance(minutesLate);
      await runScheduledTasks(context.dependencies);

      expect(await deliveryStatus(context, deliveryId)).toBe(expected);
      expect(context.httpClient.requests).toHaveLength(
        expected === 'sent' ? 1 : 0,
      );
    },
  );

  it.each([
    [60, 1],
    [61, 0],
  ])(
    'hands a pull delivery %i minutes late to the integration only when it is within the limit',
    async (minutesLate, expectedItems) => {
      const context = await createApprovedArticleContext({
        reviewSeverities: [1],
      });
      expectSuccess(
        await saveIntegration(context, {
          mode: 'pull',
          endpointUrl: null,
          credentialReference: null,
        }),
      );
      const issued = await requestJson(
        context.app,
        `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration/api-token`,
        'POST',
        {},
        context.cookie,
      );
      const token = (await issued.json()).apiToken as string;
      expectSuccess(
        await scheduleDelivery(context, '2026-12-24T00:00:00.000Z'),
      );

      context.clock.advance(minutesLate);
      const pull = await context.app.request(
        '/api/delivery-integration/deliveries?limit=10&offset=0',
        { headers: { Authorization: `Bearer ${token}` } },
      );
      expect(pull.status).toBe(200);
      expect((await pull.json()).items).toHaveLength(expectedItems);
    },
  );

  it('keeps a retry inside the 60 minute window and holds it once the window has passed', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
      httpResponses: [
        new Response('{}', { status: 500 }),
        new Response('{}', { status: 200 }),
      ],
    });
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    const retried = (
      await (await scheduleDelivery(context, '2026-12-24T00:00:00.000Z')).json()
    ).id as string;
    await runScheduledTasks(context.dependencies);
    expect(await deliveryRow(context, retried)).toMatchObject({
      status: 'scheduled',
      attempts: 1,
    });

    context.clock.advance(1);
    await runScheduledTasks(context.dependencies);
    expect(await deliveryStatus(context, retried)).toBe('sent');
    expect(context.httpClient.requests).toHaveLength(2);
  });

  it('holds a retry that falls after the 60 minute window without another request', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
      httpResponses: [new Response('{}', { status: 500 })],
    });
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    const deliveryId = (
      await (await scheduleDelivery(context, '2026-12-24T00:00:00.000Z')).json()
    ).id as string;
    await runScheduledTasks(context.dependencies);
    expect(await deliveryRow(context, deliveryId)).toMatchObject({
      status: 'scheduled',
      attempts: 1,
    });

    context.clock.advance(61);
    await runScheduledTasks(context.dependencies);
    expect(await deliveryStatus(context, deliveryId)).toBe('onHold');
    expect(context.httpClient.requests).toHaveLength(1);
  });

  it('stores a scheduled time with an offset as the UTC instant', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    const response = await scheduleDelivery(
      context,
      '2026-12-24T09:00:00+09:00',
    );
    expect(response.status).toBe(201);
    const deliveryId = (await response.json()).id as string;
    expect(
      await context.dependencies.database
        .prepare('SELECT scheduled_at FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ scheduled_at: string }>(),
    ).toEqual({ scheduled_at: '2026-12-24T00:00:00.000Z' });
  });

  it('holds a raw offset scheduled time after normalisation instead of sending it', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    const revision = await context.dependencies.database
      .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
      .bind(context.articleId)
      .first<{ id: string }>();
    const deliveryId = 'offset-overdue';
    await context.dependencies.database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        deliveryId,
        context.articleId,
        context.channelId,
        '2026-12-29T10:00:00+09:00',
        'scheduled',
        revision?.id,
      )
      .run();
    context.clock.advance(7830);
    await context.dependencies.database.exec(
      await readFile('migrations/0005_normalize_scheduled_at.sql', 'utf8'),
    );

    await runScheduledTasks(context.dependencies);

    expect(context.httpClient.requests).toEqual([]);
    expect(
      await context.dependencies.database
        .prepare('SELECT status,scheduled_at FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string; scheduled_at: string }>(),
    ).toEqual({
      status: 'onHold',
      scheduled_at: '2026-12-29T01:00:00.000Z',
    });
  });

  it('leaves a non-parseable scheduled time unchanged during normalisation', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    const revision = await context.dependencies.database
      .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
      .bind(context.articleId)
      .first<{ id: string }>();
    const deliveryId = 'invalid-scheduled-at';
    await context.dependencies.database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        deliveryId,
        context.articleId,
        context.channelId,
        'not-a-time',
        'scheduled',
        revision?.id,
      )
      .run();
    await context.dependencies.database.exec(
      await readFile('migrations/0005_normalize_scheduled_at.sql', 'utf8'),
    );

    expect(
      await context.dependencies.database
        .prepare('SELECT scheduled_at FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ scheduled_at: string }>(),
    ).toEqual({ scheduled_at: 'not-a-time' });
  });

  it('rejects a past scheduled time on create and on reschedule of an onHold delivery', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    const pastCreate = await scheduleDelivery(
      context,
      '2026-12-23T23:59:59.000Z',
    );
    expect(pastCreate.status).toBe(400);
    expect((await pastCreate.json()).error.message).toContain('現在');

    const deliveryId = (
      await (await scheduleDelivery(context, '2026-12-24T00:00:00.000Z')).json()
    ).id as string;
    context.clock.advance(61);
    await runScheduledTasks(context.dependencies);
    expect(await deliveryStatus(context, deliveryId)).toBe('onHold');

    const pastReschedule = await scheduleDelivery(
      context,
      '2026-12-24T00:30:00.000Z',
    );
    await expectError(pastReschedule, 400);
    expect(await deliveryStatus(context, deliveryId)).toBe('onHold');

    const futureReschedule = await scheduleDelivery(
      context,
      '2026-12-24T03:00:00.000Z',
    );
    expect(futureReschedule.status).toBe(201);
    expect(await deliveryStatus(context, deliveryId)).toBe('scheduled');
  });

  it('lists a late approved delivery as onHold in the delivery list until it is rescheduled', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    expectSuccess(
      await saveIntegration(context, {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    );
    const deliveryId = (
      await (await scheduleDelivery(context, '2026-12-24T00:00:00.000Z')).json()
    ).id as string;

    context.clock.advance(61);
    await runScheduledTasks(context.dependencies);

    expect(context.httpClient.requests).toEqual([]);
    const response = await context.app.request(
      '/api/tenants/example-corp/deliveries',
      { headers: { Cookie: context.cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      items: { deliveryId: string; status: string }[];
    };
    expect(
      body.items.find((item) => item.deliveryId === deliveryId)?.status,
    ).toBe('onHold');
  });

  it('rejects rescheduling a held delivery while its latest revision is not approved', async () => {
    const context = await createApprovedArticleContext({
      reviewSeverities: [1],
    });
    const deliveryId = (
      await (await scheduleDelivery(context, '2026-12-24T00:00:00.000Z')).json()
    ).id as string;
    context.clock.advance(61);
    await runScheduledTasks(context.dependencies);
    expect(await deliveryStatus(context, deliveryId)).toBe('onHold');

    await context.dependencies.database
      .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'unapproved-revision',
        context.articleId,
        2,
        'Newer unapproved title',
        'body',
        '[]',
        null,
        null,
        null,
      )
      .run();

    const response = await scheduleDelivery(
      context,
      '2026-12-24T03:00:00.000Z',
    );
    await expectError(response, 409);
    expect(await deliveryStatus(context, deliveryId)).toBe('onHold');
  });
});
