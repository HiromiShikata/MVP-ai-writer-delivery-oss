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

describe('deliveries of out-of-range stored series', () => {
  registerPreparationHooks(approvedArticle.preparation);

  it('sends the scheduled delivery of a series whose article count is in range', async () => {
    const context = await createApprovedArticleContext();
    expect((await saveIntegration(context)).status).toBe(200);
    const deliveryId = await scheduleDelivery(context);
    let httpCalls = 0;
    context.dependencies.httpClient = async () => {
      httpCalls += 1;
      return new Response(null, { status: 200 });
    };

    await runScheduledTasks(context.dependencies);

    expect(httpCalls).toBe(1);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'sent' });
  });

  it('does not send the scheduled delivery of a stored series whose article count is out of range', async () => {
    const context = await createApprovedArticleContext();
    expect((await saveIntegration(context)).status).toBe(200);
    const deliveryId = await scheduleDelivery(context);
    await context.dependencies.database
      .prepare('UPDATE series SET article_count=11')
      .run();
    let httpCalls = 0;
    context.dependencies.httpClient = async () => {
      httpCalls += 1;
      return new Response(null, { status: 200 });
    };

    await runScheduledTasks(context.dependencies);

    expect(httpCalls).toBe(0);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'scheduled' });
  });
});
