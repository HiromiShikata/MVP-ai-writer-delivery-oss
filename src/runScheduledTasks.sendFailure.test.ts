import { describe, expect, it } from 'vitest';
import { createArticlePreparation } from './testing/articlePreparation';
import {
  completePreparation,
  registerPreparationHooks,
} from './testing/preparation';
import { createTestingApp } from './testing/app';
import { runScheduledTasks } from './runScheduledTasks';

const approvedArticle = createArticlePreparation(
  { reviewSeverities: [1] },
  {},
  { approveFirstRevision: true },
);

const createApprovedArticleContext = async () => {
  await completePreparation(approvedArticle.preparation);
  const article = approvedArticle.prepared();
  const context = await createTestingApp({
    databaseSnapshot: article.snapshot,
  });
  return { ...context, ...article };
};

const saveIntegration = async (
  context: Awaited<ReturnType<typeof createApprovedArticleContext>>,
) =>
  context.app.request(
    `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: context.cookie },
      body: JSON.stringify({
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      }),
    },
  );

const scheduleDelivery = async (
  context: Awaited<ReturnType<typeof createApprovedArticleContext>>,
) => {
  const response = await context.app.request(
    `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: context.cookie },
      body: JSON.stringify({
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      }),
    },
  );
  return (await response.json()).id as string;
};

describe('delivery send failures', () => {
  registerPreparationHooks(approvedArticle.preparation);

  it.each([
    [0, 1],
    [1, 5],
    [2, 15],
  ])(
    'schedules the next attempt %i with a %i minute delay after a thrown send error',
    async (startingAttempts, delayMinutes) => {
      const context = await createApprovedArticleContext();
      expect((await saveIntegration(context)).status).toBe(200);
      const deliveryId = await scheduleDelivery(context);
      if (startingAttempts > 0)
        await context.dependencies.database
          .prepare('UPDATE deliveries SET attempts=? WHERE id=?')
          .bind(startingAttempts, deliveryId)
          .run();
      context.dependencies.httpClient = async () => {
        throw new Error('delivery connection failed');
      };

      await expect(runScheduledTasks(context.dependencies)).resolves.toBeUndefined();

      expect(
        await context.dependencies.database
          .prepare('SELECT status,attempts,next_attempt_at FROM deliveries WHERE id=?')
          .bind(deliveryId)
          .first<{ status: string; attempts: number; next_attempt_at: string }>(),
      ).toEqual({
        status: 'scheduled',
        attempts: startingAttempts + 1,
        next_attempt_at: new Date(
          context.clock.now().getTime() + delayMinutes * 60_000,
        ).toISOString(),
      });
    },
  );

  it('marks the fourth thrown send error failed and notifies the owner', async () => {
    const context = await createApprovedArticleContext();
    expect((await saveIntegration(context)).status).toBe(200);
    const deliveryId = await scheduleDelivery(context);
    await context.dependencies.database
      .prepare('UPDATE deliveries SET attempts=3 WHERE id=?')
      .bind(deliveryId)
      .run();
    context.dependencies.httpClient = async () => {
      throw new Error('delivery connection failed');
    };

    await expect(runScheduledTasks(context.dependencies)).resolves.toBeUndefined();

    expect(
      await context.dependencies.database
        .prepare('SELECT status,attempts,next_attempt_at FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string; attempts: number; next_attempt_at: string | null }>(),
    ).toEqual({ status: 'failed', attempts: 4, next_attempt_at: null });
    expect(context.mailSender.sent).toEqual([
      expect.objectContaining({ subject: '配信に失敗しました' }),
    ]);
  });

  it('continues sending another due delivery after the first send throws', async () => {
    const context = await createApprovedArticleContext();
    expect((await saveIntegration(context)).status).toBe(200);
    const firstId = await scheduleDelivery(context);
    const revision = await context.dependencies.database
      .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
      .bind(context.articleId)
      .first<{ id: string }>();
    const secondId = 'second-delivery';
    await context.dependencies.database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        secondId,
        context.articleId,
        context.channelId,
        '2026-12-24T00:00:00.000Z',
        'scheduled',
        revision?.id,
      )
      .run();
    let requests = 0;
    context.dependencies.httpClient = async () => {
      requests += 1;
      if (requests === 1) throw new Error('delivery connection failed');
      return new Response('{}', { status: 200 });
    };

    await expect(runScheduledTasks(context.dependencies)).resolves.toBeUndefined();

    expect(requests).toBe(2);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(firstId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'scheduled' });
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(secondId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'sent' });
  });

  it('sends the other due deliveries when one endpoint accepts the connection and never answers', async () => {
    const context = await createApprovedArticleContext();
    expect((await saveIntegration(context)).status).toBe(200);
    const firstId = await scheduleDelivery(context);
    const revision = await context.dependencies.database
      .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
      .bind(context.articleId)
      .first<{ id: string }>();
    const secondId = 'second-delivery-hanging-endpoint';
    await context.dependencies.database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        secondId,
        context.articleId,
        context.channelId,
        '2026-12-24T00:00:00.000Z',
        'scheduled',
        revision?.id,
      )
      .run();
    let requests = 0;
    context.dependencies.httpClient = (_url, init) => {
      requests += 1;
      if (requests > 1) return Promise.resolve(new Response('{}', { status: 200 }));
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new Error('aborted')),
        );
      });
    };

    await expect(runScheduledTasks(context.dependencies)).resolves.toBeUndefined();

    expect(requests).toBe(2);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(secondId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'sent' });
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(firstId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'scheduled' });
  }, 60_000);
});
