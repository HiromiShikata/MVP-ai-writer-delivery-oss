import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './worker';
import { createArticlePreparation } from './testing/articlePreparation';
import {
  completePreparation,
  registerPreparationHooks,
} from './testing/preparation';
import { createTestingApp } from './testing/app';

const approvedArticle = createArticlePreparation(
  { reviewSeverities: [1] },
  {},
  { approveFirstRevision: true },
);

describe('worker dependency wiring', () => {
  registerPreparationHooks(approvedArticle.preparation);

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends a due approved delivery through the global fetch receiver', async () => {
    await completePreparation(approvedArticle.preparation);
    const article = approvedArticle.prepared();
    const context = await createTestingApp({
      databaseSnapshot: article.snapshot,
    });
    const integration = await context.app.request(
      `/api/tenants/example-corp/delivery-channels/${article.channelId}/integration`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: article.cookie },
        body: JSON.stringify({
          mode: 'push',
          endpointUrl: 'https://delivery.example.test/articles',
          credentialReference: null,
        }),
      },
    );
    expect(integration.status).toBe(200);
    const delivery = await context.app.request(
      `/api/tenants/example-corp/articles/${article.articleId}/deliveries`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: article.cookie },
        body: JSON.stringify({
          deliveryChannelId: article.channelId,
          scheduledAt: '2026-12-24T00:00:00.000Z',
        }),
      },
    );
    expect(delivery.status).toBe(201);
    const deliveryId = (await delivery.json()).id as string;
    const requests: Request[] = [];
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T00:00:00.000Z'));
    vi.stubGlobal('fetch', function (this: unknown, input, init) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError('Illegal invocation');
      requests.push(new Request(input, init));
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    await expect(
      worker.scheduled(
        { scheduledTime: Date.parse('2026-12-24T00:00:00.000Z') } as ScheduledEvent,
        {
          DB: context.dependencies.database,
          ARTICLE_DELIVERY_ENABLED: 'true',
          APP_BASE_URL: 'https://writer.example.test',
          OPENAI_API_KEY: 'test-key',
          SES_REGION: 'test-region',
          SES_ACCESS_KEY_ID: 'test-access-key',
          SES_SECRET_ACCESS_KEY: 'test-secret-key',
          MAIL_FROM: 'test@example.test',
        },
        {} as ExecutionContext,
      ),
    ).resolves.toBeUndefined();
    expect(requests).toHaveLength(1);
    expect(
      await context.dependencies.database
        .prepare('SELECT status FROM deliveries WHERE id=?')
        .bind(deliveryId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'sent' });
  });
});
