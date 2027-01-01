import { describe, expect, it, vi } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
import { createTestingApp, initialAccounts, signIn } from './testing/app';
import { createArticlePreparation } from './testing/articlePreparation';
import {
  completePreparation,
  registerPreparationHooks,
} from './testing/preparation';
import {
  deliveryPullResponseSchema,
  errorResponseSchema,
  invitationResponseSchema,
  llmUsageListResponseSchema,
  sessionResponseSchema,
} from './shared/apiContract';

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
const invitationTokenFromUrl = (invitationUrl: string) => {
  const token = new URL(invitationUrl).pathname
    .split('/')
    .filter(Boolean)
    .at(-1);
  if (!token) throw new Error('invitation token was not included in the URL');
  return token;
};

const articlePreparations = new Map<
  string,
  ReturnType<typeof createArticlePreparation>
>();

const articlePreparationFor = (
  options: Parameters<typeof createTestingApp>[0] = {},
  articleOptions: { readerDescription?: string } = {},
) => {
  const setupOptions = {
    reviewSeverities: options.reviewSeverities ?? [1],
    articleDeliveryEnabled: options.articleDeliveryEnabled,
    selfSignupEnabled: options.selfSignupEnabled,
  };
  const key = JSON.stringify([setupOptions, articleOptions]);
  let entry = articlePreparations.get(key);
  if (!entry) {
    entry = createArticlePreparation(setupOptions, articleOptions);
    articlePreparations.set(key, entry);
  }
  return entry;
};

async function createArticleContext(
  options: Parameters<typeof createTestingApp>[0] = {},
  articleOptions: { readerDescription?: string } = {},
) {
  const entry = articlePreparationFor(options, articleOptions);
  await completePreparation(entry.preparation);
  const article = entry.prepared();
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
}

const planPreparation = createArticlePreparation({ reviewSeverities: [1] });
const compositionPreparation = createArticlePreparation({
  reviewSeverities: [1],
  articleCompositionEnabled: true,
});
const readerPreparation = createArticlePreparation(
  { reviewSeverities: [1] },
  { readerDescription: '展示会読者（本文は350字以内）' },
);
const channelPreparation = createArticlePreparation({ reviewSeverities: [1] });

const scratchArticle = async (
  entry: ReturnType<typeof createArticlePreparation>,
  options: { articleCompositionEnabled?: boolean } = {},
) => {
  await completePreparation(entry.preparation);
  const article = entry.prepared();
  await createTestingApp({
    databaseSnapshot: article.snapshot,
    articleCompositionEnabled: options.articleCompositionEnabled,
  });
  return {
    ...article.context,
    cookie: article.cookie,
    channelId: article.channelId,
    seriesId: article.seriesId,
    articleId: article.articleId,
  };
};

describe('REST contract on a real D1 application', () => {
  registerPreparationHooks(
    articlePreparationFor({ reviewSeverities: [1] }).preparation,
  );
  registerPreparationHooks(
    articlePreparationFor({ reviewSeverities: [3] }).preparation,
  );
  registerPreparationHooks(
    articlePreparationFor({ reviewSeverities: [[5], [5], [5], [2]] })
      .preparation,
  );
  registerPreparationHooks(planPreparation.preparation);
  registerPreparationHooks(readerPreparation.preparation);
  registerPreparationHooks(channelPreparation.preparation);
  it('creates a writer revision job for an unsent draft article', async () => {
    const context = await createArticleContext();
    const response = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );

    expect(response.status).toBe(202);
    const body = (await response.json()) as { id?: string };
    expect(body.id).toEqual(expect.any(String));
    const job = await context.dependencies.database
      .prepare('SELECT id,kind,target_id FROM llm_jobs WHERE id=?')
      .bind(body.id)
      .first<{ id: string; kind: string; target_id: string }>();
    expect(job).toEqual({
      id: body.id,
      kind: 'writer-revision',
      target_id: context.articleId,
    });
  });

  it('rejects non-delivery credential references and disables delivery routes and work', async () => {
    const enabled = await createTestingApp();
    const cookie = await signIn(
      enabled.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const channel = await requestJson(
      enabled.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '配信', readerDescription: '読者' },
      cookie,
    );
    const invalid = await requestJson(
      enabled.app,
      `/api/tenants/example-corp/delivery-channels/${(await channel.json()).id}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test',
        credentialReference: 'OPENAI_API_KEY',
      },
      cookie,
    );
    await expectError(invalid, 400);

    const disabled = await createTestingApp({ articleDeliveryEnabled: false });
    expect(
      (await disabled.app.request('/api/tenants/example-corp/series')).status,
    ).toBe(404);
    expect(
      (await disabled.app.request('/api/delivery-integration/deliveries'))
        .status,
    ).toBe(404);
    await runScheduledTasks(disabled.dependencies);
    expect(disabled.httpClient.requests).toHaveLength(0);
  });

  it('does not allow a tenant URL to operate on another tenant article', async () => {
    const context = await createArticleContext();
    const superCookie = await signIn(
      context.app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    await requestJson(
      context.app,
      '/api/admin/tenants',
      'POST',
      { name: '別テナント', slug: 'other-tenant' },
      superCookie,
    );
    const paths = [
      `/api/tenants/other-tenant/articles/${context.articleId}`,
      `/api/tenants/other-tenant/articles/${context.articleId}/approval`,
      `/api/tenants/other-tenant/articles/${context.articleId}/revisions`,
      `/api/tenants/other-tenant/articles/${context.articleId}/writer-revisions`,
      `/api/tenants/other-tenant/articles/${context.articleId}/deliveries`,
    ];
    for (const [index, path] of paths.entries())
      await expectError(
        index === 0
          ? await context.app.request(path, {
              headers: { Cookie: superCookie },
            })
          : await requestJson(
              context.app,
              path,
              index === 1 ? 'PUT' : 'POST',
              index === 1
                ? { revisionNumber: 1 }
                : index === 2
                  ? {
                      baseRevisionNumber: 1,
                      title: 'x',
                      body: 'x',
                      lineEvidences: [],
                    }
                  : index === 4
                    ? {
                        deliveryChannelId: context.channelId,
                        scheduledAt: '2026-12-24T00:00:00.000Z',
                      }
                    : {},
              superCookie,
            ),
        404,
      );
  });

  it('creates roles, accepts an invitation, and exposes the session contract', async () => {
    const { app } = await createTestingApp();
    const ownerCookie = await signIn(
      app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await requestJson(
      app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験編集者', permissions: ['seriesArticleView'] },
      ownerCookie,
    );
    expect(role.status).toBe(201);
    const invitation = await requestJson(
      app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'writer@example.test',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      ownerCookie,
    );
    expect(invitation.status).toBe(201);
    const token = invitationTokenFromUrl(
      (await invitation.json()).invitationUrl,
    );
    const details = await app.request(`/api/invitations/${token}`);
    expect(details.status).toBe(200);
    invitationResponseSchema.parse(await details.json());
    const accepted = await requestJson(
      app,
      `/api/invitations/${token}/acceptance`,
      'POST',
      { name: '試験 執筆者', password: 'FixtureWriterPassword2026!' },
    );
    expect(accepted.status).toBe(201);
    const session = await app.request('/api/session', {
      headers: { Cookie: accepted.headers.get('set-cookie')?.split(';', 1)[0] },
    });
    expect(session.status).toBe(200);
    sessionResponseSchema.parse(await session.json());
  });

  it('returns only the requested tenant users from the admin tenant detail endpoint', async () => {
    const { app, dependencies } = await createTestingApp();
    const superCookie = await signIn(
      app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    const createdTenant = await requestJson(
      app,
      '/api/admin/tenants',
      'POST',
      { name: '試験 第二テナント', slug: 'second-tenant' },
      superCookie,
    );
    expect(createdTenant.status).toBe(201);
    const tenant = (await createdTenant.json()) as { id: string };
    const role = await dependencies.database
      .prepare('SELECT id FROM roles WHERE tenant_id=?')
      .bind(tenant.id)
      .first<{ id: string }>();
    if (!role) throw new Error('tenant owner role was not created');
    await dependencies.database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        'second-tenant-user',
        'second-owner@example.test',
        '第二テナント担当者',
        'test-password-hash',
        'active',
      )
      .run();
    await dependencies.database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind('second-tenant-user', role.id, 'active')
      .run();

    const firstTenant = await app.request('/api/admin/tenants/example-corp', {
      headers: { Cookie: superCookie },
    });
    const secondTenant = await app.request('/api/admin/tenants/second-tenant', {
      headers: { Cookie: superCookie },
    });
    expect(firstTenant.status).toBe(200);
    expect(secondTenant.status).toBe(200);
    const firstUsers = (await firstTenant.json()).users as { email: string }[];
    const secondUsers = (await secondTenant.json()).users as {
      email: string;
    }[];
    expect(
      firstUsers.some((user) => user.email === 'second-owner@example.test'),
    ).toBe(false);
    expect(
      secondUsers.some((user) => user.email === 'second-owner@example.test'),
    ).toBe(true);
  });

  it('requires plan work before approval and then runs writing and review work', async () => {
    const context = await scratchArticle(planPreparation);
    const detail = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );
    expect(detail.status).toBe(200);
    expect((await detail.json()).article.status).toBe('awaitingApproval');
    expect(
      context.languageModel.requests.map(
        (request) => (request as { schemaName: string }).schemaName,
      ),
    ).toEqual(expect.arrayContaining(['seriesPlan', 'article', 'review']));
  });

  it('writes the first revision in staged order, saves each stage once, and exposes the composition', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const schemaNames = () =>
      context.languageModel.requests.map(
        (request) => (request as { schemaName: string }).schemaName,
      );
    expect(schemaNames()).toEqual([
      'seriesPlan',
      'compositionPlan',
      ...Array.from({ length: 7 }, () => 'compositionVote'),
      ...Array.from({ length: 3 }, () => 'compositionDraft'),
      'compositionReading',
      'compositionFinish',
      'compositionGrounding',
      'review',
    ]);
    const stages = await context.dependencies.database
      .prepare(
        'SELECT COUNT(*) AS count FROM composition_stages WHERE article_id=?',
      )
      .bind(context.articleId)
      .first<{ count: number }>();
    expect(stages?.count).toBe(14);
    const detail = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );
    const body = await detail.json();
    expect(body.revisions[0].composition).toEqual(
      expect.objectContaining({
        selectedSubject: 'Example Event 2026',
        subjectCandidates: [
          expect.objectContaining({ rank: 1, subject: 'Example Event 2026' }),
        ],
      }),
    );
  });

  it('does not call a saved stage again on a later scheduler pass', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const before = context.languageModel.requests.length;
    await runScheduledTasks(context.dependencies);
    expect(context.languageModel.requests.length).toBe(before);
  });

  it('keeps draining a first-revision job started before the composition flag was on', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const database = context.dependencies.database;
    await database
      .prepare(
        'DELETE FROM reviews WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare(
        'DELETE FROM revision_settings WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM revisions WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM composition_stages WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM llm_jobs WHERE job_key LIKE ? OR job_key LIKE ?')
      .bind(`composition:${context.articleId}:%`, `reviews:%`)
      .run();
    const now = context.dependencies.clock.now().toISOString();
    await context.dependencies.database
      .prepare(
        'INSERT INTO llm_jobs (id,job_key,kind,target_id,status,attempts,lease_until,error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        'legacy-first-revision-job',
        `article:${context.articleId}:1`,
        'article',
        String(context.articleId),
        'failed',
        1,
        null,
        'previous attempt',
        now,
        now,
      )
      .run();
    const requestsBefore = context.languageModel.requests.length;
    await runScheduledTasks(context.dependencies);
    const schemaNames = context.languageModel.requests
      .slice(requestsBefore)
      .map((request) => request.schemaName);
    expect(schemaNames).toContain('article');
    expect(schemaNames).not.toContain('compositionPlan');
    const legacyJob = await context.dependencies.database
      .prepare('SELECT status FROM llm_jobs WHERE id=?')
      .bind('legacy-first-revision-job')
      .first<{ status: string }>();
    expect(legacyJob?.status).toBe('done');
  });

  it('does not call a staged stage again after three failed attempts', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const database = context.dependencies.database;
    await database
      .prepare(
        'DELETE FROM reviews WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare(
        'DELETE FROM revision_settings WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM revisions WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM composition_stages WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM llm_jobs WHERE job_key LIKE ? OR job_key LIKE ?')
      .bind(`composition:${context.articleId}:%`, `reviews:%`)
      .run();
    const now = context.dependencies.clock.now().toISOString();
    await context.dependencies.database
      .prepare(
        'INSERT INTO llm_jobs (id,job_key,kind,target_id,status,attempts,lease_until,error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        'exhausted-plan-job',
        `composition:${context.articleId}:1:plan`,
        'article',
        String(context.articleId),
        'failed',
        3,
        null,
        'third failed attempt',
        now,
        now,
      )
      .run();
    const requestsBefore = context.languageModel.requests.length;
    await runScheduledTasks(context.dependencies);
    const schemaNames = context.languageModel.requests
      .slice(requestsBefore)
      .map((request) => request.schemaName);
    expect(schemaNames).not.toContain('compositionPlan');
    const legacyJob = await context.dependencies.database
      .prepare('SELECT status FROM llm_jobs WHERE id=?')
      .bind('exhausted-plan-job')
      .first<{ status: string }>();
    expect(legacyJob?.status).toBe('failed');
  });

  it('fails the draft jobs when a vote picked no learning', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const database = context.dependencies.database;
    await database
      .prepare(
        'DELETE FROM reviews WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare(
        'DELETE FROM revision_settings WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM revisions WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM composition_stages WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM llm_jobs WHERE job_key LIKE ? OR job_key LIKE ?')
      .bind(`composition:${context.articleId}:%`, `reviews:%`)
      .run();
    const now = context.dependencies.clock.now().toISOString();
    const plan = {
      subjectIdeas: ['subject one', 'subject two', 'subject three'],
      learnings: ['learning one', 'learning two'],
      readers: Array.from({ length: 7 }, (_, index) => `reader ${index + 1}`),
      top: [],
    };
    const insertStage = (stage: string, output: unknown) =>
      database
        .prepare('INSERT INTO composition_stages VALUES (?,?,?,?,?)')
        .bind(context.articleId, 1, stage, JSON.stringify(output), now)
        .run();
    await insertStage('plan', plan);
    for (let index = 1; index <= 7; index += 1)
      await insertStage(`vote${index}`, {
        subjects: [{ number: 1, impression: 'impression' }],
        learnings: [],
      });
    await runScheduledTasks(context.dependencies);
    for (const stage of ['draft1', 'draft2', 'draft3']) {
      const job = await database
        .prepare('SELECT status,error FROM llm_jobs WHERE job_key=?')
        .bind(`composition:${context.articleId}:1:${stage}`)
        .first<{ status: string; error: string }>();
      expect(job?.status).toBe('failed');
      expect(job?.error).toBe('the votes chose no subject or no learning');
    }
  });

  it('fails the finish job when a vote picked no learning', async () => {
    const context = await scratchArticle(compositionPreparation, {
      articleCompositionEnabled: true,
    });
    const database = context.dependencies.database;
    await database
      .prepare(
        'DELETE FROM reviews WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare(
        'DELETE FROM revision_settings WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      )
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM revisions WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM composition_stages WHERE article_id=?')
      .bind(context.articleId)
      .run();
    await database
      .prepare('DELETE FROM llm_jobs WHERE job_key LIKE ? OR job_key LIKE ?')
      .bind(`composition:${context.articleId}:%`, `reviews:%`)
      .run();
    const now = context.dependencies.clock.now().toISOString();
    const plan = {
      subjectIdeas: ['subject one', 'subject two', 'subject three'],
      learnings: ['learning one', 'learning two'],
      readers: Array.from({ length: 7 }, (_, index) => `reader ${index + 1}`),
      top: [],
    };
    const insertStage = (stage: string, output: unknown) =>
      database
        .prepare('INSERT INTO composition_stages VALUES (?,?,?,?,?)')
        .bind(context.articleId, 1, stage, JSON.stringify(output), now)
        .run();
    await insertStage('plan', plan);
    for (let index = 1; index <= 7; index += 1)
      await insertStage(`vote${index}`, {
        subjects: [{ number: 1, impression: 'impression' }],
        learnings: [],
      });
    await insertStage('read', {
      readings: [1, 2, 3].map((draft) => ({
        draft,
        stoppedAt: null,
        likedLines: [],
        unneededLines: [],
        snagPhrases: [],
        takeaway: 'takeaway',
        interestScore: 5,
        learningScore: 5,
      })),
      bestDraft: 1,
      improvements: [],
    });
    for (let index = 1; index <= 3; index += 1)
      await insertStage(`draft${index}`, {
        subject: 'subject one',
        body: 'body',
      });
    await runScheduledTasks(context.dependencies);
    for (const stage of ['finish']) {
      const job = await database
        .prepare('SELECT status,error FROM llm_jobs WHERE job_key=?')
        .bind(`composition:${context.articleId}:1:${stage}`)
        .first<{ status: string; error: string }>();
      expect(job?.status).toBe('failed');
      expect(job?.error).toBe('the votes chose no learning');
    }
  });

  it('asks the writer to follow source, reader, or style-guide body length', async () => {
    const context = await scratchArticle(readerPreparation);

    const articleRequest = context.languageModel.requests.find(
      (request) => request.schemaName === 'article',
    );
    expect(articleRequest).toBeDefined();
    expect(articleRequest?.systemPrompt).not.toMatch(/800|1500/);
    expect(articleRequest?.systemPrompt).toContain(
      '素材、読者の説明、または文体ガイドで指定された長さに従い',
    );
    const readerDescription = articleRequest?.userPrompt
      .split('デリバリーチャネル\n')[1]
      .split('\n\n')[0]
      .split('\n読者: ')[1];
    expect(readerDescription).toEqual('展示会読者（本文は350字以内）');
    const savedRevision = await context.dependencies.database
      .prepare('SELECT title,body FROM revisions WHERE article_id=?')
      .bind(context.articleId)
      .first<{ title: string; body: string }>();
    expect(savedRevision).toEqual({
      title: 'Example Event 2026',
      body: '一行目\n二行目',
    });
  });

  it('asks the writer to follow the delivery channel reviewers', async () => {
    const context = await scratchArticle(channelPreparation);
    const articleRequest = context.languageModel.requests.find(
      (request) => request.schemaName === 'article',
    );

    expect(articleRequest).toBeDefined();
    expect(articleRequest?.userPrompt).toContain('試験 レビュアー');
    expect(articleRequest?.userPrompt).toContain('読者');
    expect(articleRequest?.userPrompt).toContain('厳密に確認');
  });

  it('creates and reviews successive human-requested writer revisions below the rewrite threshold', async () => {
    const context = await createArticleContext({ reviewSeverities: [3] });
    const firstWriterRequestCount = context.languageModel.requests.filter(
      (request) => (request as { schemaName: string }).schemaName === 'article',
    ).length;
    const firstRevisionRequest = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );
    expect(firstRevisionRequest.status).toBe(202);

    await runScheduledTasks(context.dependencies);

    const firstRevisionResult = await context.dependencies.database
      .prepare(
        'SELECT number FROM revisions WHERE article_id=? ORDER BY number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(
      firstRevisionResult.results.map((revision) => revision.number),
    ).toEqual([1, 2]);
    const firstRevisionWriterRequest = context.languageModel.requests
      .filter(
        (request) =>
          (request as { schemaName: string }).schemaName === 'article',
      )
      .at(firstWriterRequestCount) as { userPrompt: string } | undefined;
    expect(firstRevisionWriterRequest?.userPrompt).toContain('確認');
    expect(firstRevisionWriterRequest?.userPrompt).toContain('修正');
    expect(firstRevisionWriterRequest?.userPrompt).toContain('試験 レビュアー');
    expect(firstRevisionWriterRequest?.userPrompt).toContain('読者');
    expect(firstRevisionWriterRequest?.userPrompt).toContain('厳密に確認');
    expect(firstRevisionWriterRequest?.userPrompt).toMatch(
      /^現在の本文の字数:/m,
    );
    const firstRevisionReview = await context.dependencies.database
      .prepare(
        'SELECT revisions.number FROM reviews JOIN revisions ON revisions.id=reviews.revision_id WHERE revisions.article_id=? ORDER BY revisions.number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(firstRevisionReview.results.map((review) => review.number)).toEqual([
      1, 2,
    ]);
    const firstJob = await context.dependencies.database
      .prepare('SELECT status FROM llm_jobs WHERE id=?')
      .bind((await firstRevisionRequest.json()).id)
      .first<{ status: string }>();
    expect(firstJob?.status).not.toBe('pending');

    const secondRevisionRequest = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );
    expect(secondRevisionRequest.status).toBe(202);

    await runScheduledTasks(context.dependencies);

    const secondRevisionResult = await context.dependencies.database
      .prepare(
        'SELECT number FROM revisions WHERE article_id=? ORDER BY number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(
      secondRevisionResult.results.map((revision) => revision.number),
    ).toEqual([1, 2, 3]);
    const secondRevisionReview = await context.dependencies.database
      .prepare(
        'SELECT revisions.number FROM reviews JOIN revisions ON revisions.id=reviews.revision_id WHERE revisions.article_id=? ORDER BY revisions.number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(secondRevisionReview.results.map((review) => review.number)).toEqual(
      [1, 2, 3],
    );
    const secondJob = await context.dependencies.database
      .prepare('SELECT status FROM llm_jobs WHERE id=?')
      .bind((await secondRevisionRequest.json()).id)
      .first<{ status: string }>();
    expect(secondJob?.status).not.toBe('pending');
  });

  it('creates a new writer revision after the previous job exhausts its retries', async () => {
    const context = await createArticleContext();
    const workingComplete = context.languageModel.complete.bind(
      context.languageModel,
    );
    context.languageModel.complete = async () => {
      throw new Error('language model unavailable');
    };

    const failedRequest = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );
    expect(failedRequest.status).toBe(202);
    const failedJobId = (await failedRequest.json()).id as string;
    await runScheduledTasks(context.dependencies);

    const exhaustedJob = await context.dependencies.database
      .prepare('SELECT attempts,status FROM llm_jobs WHERE id=?')
      .bind(failedJobId)
      .first<{ attempts: number; status: string }>();
    expect(exhaustedJob).toEqual({ attempts: 3, status: 'failed' });

    context.languageModel.complete = workingComplete;
    const retryRequest = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );
    expect(retryRequest.status).toBe(202);

    await runScheduledTasks(context.dependencies);

    const revisions = await context.dependencies.database
      .prepare(
        'SELECT number FROM revisions WHERE article_id=? ORDER BY number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(revisions.results.map((revision) => revision.number)).toEqual([
      1, 2,
    ]);
  });

  it('keeps approved and scheduled article statuses across scheduler ticks', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    expectSuccess(
      await requestJson(
        context.app,
        `/api/tenants/example-corp/articles/${context.articleId}/approval`,
        'PUT',
        { revisionNumber: 1 },
        context.cookie,
      ),
    );
    await runScheduledTasks(context.dependencies);
    const approvedArticle = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(approvedArticle?.status).toBe('approved');

    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-25T00:00:00.000Z',
      },
      context.cookie,
    );
    expect(delivery.status).toBe(201);
    await runScheduledTasks(context.dependencies);
    const scheduledArticle = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(scheduledArticle?.status).toBe('scheduled');
  });

  it('allows writer revisions before delivery and rejects them while sending', async () => {
    const sendingContext = await createArticleContext({
      reviewSeverities: [1],
    });
    expectSuccess(
      await requestJson(
        sendingContext.app,
        `/api/tenants/example-corp/articles/${sendingContext.articleId}/approval`,
        'PUT',
        { revisionNumber: 1 },
        sendingContext.cookie,
      ),
    );
    const sendingDelivery = await requestJson(
      sendingContext.app,
      `/api/tenants/example-corp/articles/${sendingContext.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: sendingContext.channelId,
        scheduledAt: '2026-12-25T00:00:00.000Z',
      },
      sendingContext.cookie,
    );
    await sendingContext.dependencies.database
      .prepare('UPDATE deliveries SET status=? WHERE id=?')
      .bind('sending', (await sendingDelivery.json()).id)
      .run();
    const sendingRevisionRequest = await requestJson(
      sendingContext.app,
      `/api/tenants/example-corp/articles/${sendingContext.articleId}/writer-revisions`,
      'POST',
      {},
      sendingContext.cookie,
    );
    expect(sendingRevisionRequest.status).toBe(409);
    const sendingJobs = await sendingContext.dependencies.database
      .prepare('SELECT id FROM llm_jobs WHERE kind=? AND target_id=?')
      .bind('writer-revision', sendingContext.articleId)
      .all<{ id: string }>();
    expect(sendingJobs.results).toEqual([]);

    const scheduledContext = await createArticleContext({
      reviewSeverities: [1],
    });
    expectSuccess(
      await requestJson(
        scheduledContext.app,
        `/api/tenants/example-corp/articles/${scheduledContext.articleId}/approval`,
        'PUT',
        { revisionNumber: 1 },
        scheduledContext.cookie,
      ),
    );
    const scheduledDelivery = await requestJson(
      scheduledContext.app,
      `/api/tenants/example-corp/articles/${scheduledContext.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: scheduledContext.channelId,
        scheduledAt: '2026-12-25T00:00:00.000Z',
      },
      scheduledContext.cookie,
    );
    const scheduledDeliveryId = (await scheduledDelivery.json()).id as string;
    const scheduledRevisionRequest = await requestJson(
      scheduledContext.app,
      `/api/tenants/example-corp/articles/${scheduledContext.articleId}/writer-revisions`,
      'POST',
      {},
      scheduledContext.cookie,
    );
    expect(scheduledRevisionRequest.status).toBe(202);

    await runScheduledTasks(scheduledContext.dependencies);

    const revisions = await scheduledContext.dependencies.database
      .prepare(
        'SELECT number,approved_by FROM revisions WHERE article_id=? ORDER BY number',
      )
      .bind(scheduledContext.articleId)
      .all<{ number: number; approved_by: string | null }>();
    expect(revisions.results).toEqual([
      { number: 1, approved_by: expect.any(String) },
      { number: 2, approved_by: null },
    ]);
    const revisedArticle = await scheduledContext.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(scheduledContext.articleId)
      .first<{ status: string }>();
    expect(revisedArticle?.status).toBe('awaitingApproval');

    scheduledContext.clock.advance(24 * 60);
    await runScheduledTasks(scheduledContext.dependencies);

    const heldDelivery = await scheduledContext.dependencies.database
      .prepare('SELECT status FROM deliveries WHERE id=?')
      .bind(scheduledDeliveryId)
      .first<{ status: string }>();
    expect(heldDelivery?.status).toBe('onHold');
    expect(scheduledContext.httpClient.requests).toEqual([]);
  });

  it('does not process a legacy writer revision job for a delivered article', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      },
      context.cookie,
    );
    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    const deliveryId = (await delivery.json()).id as string;
    await runScheduledTasks(context.dependencies);

    const legacyJobId = `legacy-${context.articleId}`;
    const now = context.clock.now().toISOString();
    await context.dependencies.database
      .prepare(
        'INSERT INTO llm_jobs (id,job_key,kind,target_id,status,attempts,lease_until,error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        legacyJobId,
        `writer-revision:${context.articleId}`,
        'writer-revision',
        context.articleId,
        'pending',
        0,
        null,
        null,
        now,
        now,
      )
      .run();

    await runScheduledTasks(context.dependencies);

    const revisions = await context.dependencies.database
      .prepare(
        'SELECT number FROM revisions WHERE article_id=? ORDER BY number',
      )
      .bind(context.articleId)
      .all<{ number: number }>();
    expect(revisions.results.map((revision) => revision.number)).toEqual([1]);
    const article = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(article?.status).toBe('delivered');
    const sentDelivery = await context.dependencies.database
      .prepare('SELECT status FROM deliveries WHERE id=?')
      .bind(deliveryId)
      .first<{ status: string }>();
    expect(sentDelivery?.status).toBe('sent');
    const failedJob = await context.dependencies.database
      .prepare('SELECT status,error FROM llm_jobs WHERE id=?')
      .bind(legacyJobId)
      .first<{ status: string; error: string | null }>();
    expect(failedJob?.status).toBe('failed');
    expect(failedJob?.error).toContain('delivery');
  });

  it.each([
    { articleStatus: 'writing', expectedStatus: 409, expectsJob: false },
    { articleStatus: 'reviewing', expectedStatus: 409, expectsJob: false },
    {
      articleStatus: 'awaitingApproval',
      expectedStatus: 202,
      expectsJob: true,
    },
    { articleStatus: 'approved', expectedStatus: 202, expectsJob: true },
  ])(
    'rejects writer revisions while an article is being written or reviewed: $articleStatus',
    async ({ articleStatus, expectedStatus, expectsJob }) => {
      const context = await createArticleContext();
      await context.dependencies.database
        .prepare('UPDATE articles SET status=? WHERE id=?')
        .bind(articleStatus, context.articleId)
        .run();

      const revisionRequest = await requestJson(
        context.app,
        `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
        'POST',
        {},
        context.cookie,
      );

      expect(revisionRequest.status).toBe(expectedStatus);
      const jobs = await context.dependencies.database
        .prepare('SELECT id FROM llm_jobs WHERE kind=? AND target_id=?')
        .bind('writer-revision', context.articleId)
        .all<{ id: string }>();
      expect(jobs.results).toEqual(
        expectsJob ? [{ id: (await revisionRequest.json()).id }] : [],
      );
    },
  );

  it('runs the automatic writer fix at most twice and stops after a low-severity review', async () => {
    const context = await createArticleContext({
      reviewSeverities: [[5], [5], [5], [2]],
    });
    const article = await (
      await context.app.request(
        `/api/tenants/example-corp/articles/${context.articleId}`,
        { headers: { Cookie: context.cookie } },
      )
    ).json();
    expect(article.article.status).toBe('awaitingApproval');
    expect(
      article.revisions.map((revision: { number: number }) => revision.number),
    ).toEqual([1, 2, 3]);
  });

  it('stops the writer fix loop when the next review has no severe finding', async () => {
    const context = await createArticleContext({
      reviewSeverities: [[5], [2]],
    });
    const article = await (
      await context.app.request(
        `/api/tenants/example-corp/articles/${context.articleId}`,
        { headers: { Cookie: context.cookie } },
      )
    ).json();
    expect(article.article.status).toBe('awaitingApproval');
    expect(
      article.revisions.map((revision: { number: number }) => revision.number),
    ).toEqual([1, 2]);
  });

  it('requires a scheduler pass after a human edit before approval', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    expectSuccess(
      await requestJson(
        context.app,
        `/api/tenants/example-corp/articles/${context.articleId}/approval`,
        'PUT',
        { revisionNumber: 1 },
        context.cookie,
      ),
    );
    const edit = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/revisions`,
      'POST',
      {
        title: '人間編集',
        body: '編集済み',
        baseRevisionNumber: 1,
        lineEvidences: [],
      },
      context.cookie,
    );
    expect(edit.status).toBe(201);
    expect(
      (
        await requestJson(
          context.app,
          `/api/tenants/example-corp/articles/${context.articleId}/approval`,
          'PUT',
          { revisionNumber: 2 },
          context.cookie,
        )
      ).status,
    ).toBeGreaterThanOrEqual(400);
    await runScheduledTasks(context.dependencies);
    expectSuccess(
      await requestJson(
        context.app,
        `/api/tenants/example-corp/articles/${context.articleId}/approval`,
        'PUT',
        { revisionNumber: 2 },
        context.cookie,
      ),
    );
  });

  it('restricts admin usage, and accepts only an issued pull token', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    await expectError(
      await context.app.request('/api/admin/llm-usages', {
        headers: { Cookie: ownerCookie },
      }),
      403,
    );
    const superCookie = await signIn(
      context.app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    const usage = await context.app.request('/api/admin/llm-usages', {
      headers: { Cookie: superCookie },
    });
    expect(usage.status).toBe(200);
    llmUsageListResponseSchema.parse(await usage.json());
    const channel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: 'Pull配信', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const channelId = (await channel.json()).id as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      ownerCookie,
    );
    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration/api-token`,
      'POST',
      {},
      ownerCookie,
    );
    const token = (await issued.json()).apiToken as string;
    await expectError(
      await context.app.request('/api/delivery-integration/deliveries', {
        headers: { Authorization: 'Bearer random-token' },
      }),
      401,
    );
    const pull = await context.app.request(
      '/api/delivery-integration/deliveries?limit=10&offset=0',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(pull.status).toBe(200);
    deliveryPullResponseSchema.parse(await pull.json());
  });

  it('lists whether each channel has a saved integration, scoped to the tenant and without integration values', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const savedChannel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '連携保存済み', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const unsavedChannel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '連携未保存', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const savedChannelId = (await savedChannel.json()).id as string;
    const unsavedChannelId = (await unsavedChannel.json()).id as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${savedChannelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      ownerCookie,
    );
    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${savedChannelId}/integration/api-token`,
      'POST',
      {},
      ownerCookie,
    );
    const issuedToken = (await issued.json()).apiToken as string;

    const database = context.dependencies.database;
    await database.batch([
      database.prepare(
        "INSERT INTO tenants (id,name,slug,status) VALUES ('other-tenant','別テナント','other-tenant','active')",
      ),
      database.prepare(
        "INSERT INTO delivery_channels (id,tenant_id,name,reader_description) VALUES ('other-channel','other-tenant','別テナントの配信','読者')",
      ),
      database.prepare(
        "INSERT INTO integrations (channel_id,mode,endpoint_url,credential_reference,api_token_hash) VALUES ('other-channel','pull','https://other.example.test/hook','other-secret-reference','other-token-hash')",
      ),
    ]);

    const listed = await context.app.request(
      '/api/tenants/example-corp/delivery-channels',
      { headers: { Cookie: ownerCookie } },
    );
    expect(listed.status).toBe(200);
    const listedText = await listed.text();
    const body = JSON.parse(listedText) as {
      items: Record<string, unknown>[];
      total: number;
    };
    expect(body.total).toBe(2);
    expect(body.items.map((item) => [item.id, item.hasIntegration])).toEqual([
      [savedChannelId, true],
      [unsavedChannelId, false],
    ]);
    for (const item of body.items)
      expect(Object.keys(item).sort()).toEqual([
        'hasIntegration',
        'id',
        'name',
        'readerDescription',
        'tenantId',
      ]);
    for (const secret of [
      issuedToken,
      'other-token-hash',
      'other-secret-reference',
      'https://other.example.test/hook',
      'api_token_hash',
      'credential_reference',
    ])
      expect(listedText).not.toContain(secret);
  });

  it('rejects API token issuance before an integration is saved', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const channel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '未設定配信', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const channelId = (await channel.json()).id as string;

    const response = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration/api-token`,
      'POST',
      {},
      ownerCookie,
    );

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.apiToken).toBeUndefined();
    expect(body.error.code).toBe('integrationNotSaved');
  });

  it('issues an API token after saving a pull integration and accepts it for deliveries', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const channel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '保存済み配信', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const channelId = (await channel.json()).id as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      ownerCookie,
    );

    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${channelId}/integration/api-token`,
      'POST',
      {},
      ownerCookie,
    );
    expect(issued.status).toBe(201);
    const token = (await issued.json()).apiToken as string;
    expect(token).toEqual(expect.any(String));

    const deliveries = await context.app.request(
      '/api/delivery-integration/deliveries?limit=10&offset=0',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(deliveries.status).toBe(200);
    deliveryPullResponseSchema.parse(await deliveries.json());
  });

  it('delivers the newest approved revision for a scheduled pull delivery', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      context.cookie,
    );
    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration/api-token`,
      'POST',
      {},
      context.cookie,
    );
    const token = (await issued.json()).apiToken as string;
    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:01:00.000Z',
      },
      context.cookie,
    );
    const deliveryId = (await delivery.json()).id as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/revisions`,
      'POST',
      {
        title: '承認済みの新しい題名',
        body: '承認済みの新しい本文',
        baseRevisionNumber: 1,
        lineEvidences: [],
      },
      context.cookie,
    );
    const approvalWhileReviewing = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 2 },
      context.cookie,
    );
    expect(approvalWhileReviewing.status).toBe(409);
    await runScheduledTasks(context.dependencies);
    const reviewedArticle = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(reviewedArticle?.status).toBe('awaitingApproval');
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 2 },
      context.cookie,
    );
    const reapprovedArticle = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(reapprovedArticle?.status).toBe('scheduled');
    context.clock.advance(2);
    await runScheduledTasks(context.dependencies);

    const sentRevision = await context.dependencies.database
      .prepare(
        'SELECT r.number FROM deliveries d JOIN revisions r ON r.id=d.sent_revision_id WHERE d.id=?',
      )
      .bind(deliveryId)
      .first<{ number: number }>();
    expect(sentRevision?.number).toBe(2);
    const pull = await context.app.request(
      '/api/delivery-integration/deliveries?limit=10&offset=0',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const body = deliveryPullResponseSchema.parse(await pull.json());
    expect(body.items).toEqual([
      expect.objectContaining({
        deliveryId,
        title: '承認済みの新しい題名',
        body: '承認済みの新しい本文',
      }),
    ]);
  });

  it('does not pull a due delivery while its newest revision is unapproved', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      context.cookie,
    );
    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration/api-token`,
      'POST',
      {},
      context.cookie,
    );
    const token = (await issued.json()).apiToken as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/revisions`,
      'POST',
      {
        title: '未承認の新しい題名',
        body: '未承認の新しい本文',
        baseRevisionNumber: 1,
        lineEvidences: [],
      },
      context.cookie,
    );

    const pull = await context.app.request(
      '/api/delivery-integration/deliveries?limit=10&offset=0',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(deliveryPullResponseSchema.parse(await pull.json())).toEqual({
      items: [],
      total: 0,
    });
  });

  it('reschedules an onHold delivery with the newly approved revision', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      },
      context.cookie,
    );
    const original = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    const deliveryId = (await original.json()).id as string;
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/revisions`,
      'POST',
      {
        title: '保留後に承認する題名',
        body: '保留後に承認する本文',
        baseRevisionNumber: 1,
        lineEvidences: [],
      },
      context.cookie,
    );
    const approvalWhileReviewing = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 2 },
      context.cookie,
    );
    expect(approvalWhileReviewing.status).toBe(409);
    await runScheduledTasks(context.dependencies);
    const reviewedArticle = await context.dependencies.database
      .prepare('SELECT status FROM articles WHERE id=?')
      .bind(context.articleId)
      .first<{ status: string }>();
    expect(reviewedArticle?.status).toBe('awaitingApproval');
    const onHold = await context.dependencies.database
      .prepare('SELECT status FROM deliveries WHERE id=?')
      .bind(deliveryId)
      .first<{ status: string }>();
    expect(onHold?.status).toBe('onHold');

    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 2 },
      context.cookie,
    );
    const rescheduled = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:10:00.000Z',
      },
      context.cookie,
    );
    expect(rescheduled.status).toBe(201);
    expect(await rescheduled.json()).toMatchObject({
      id: deliveryId,
      scheduledAt: '2026-12-24T00:10:00.000Z',
      status: 'scheduled',
    });
    const deliveryRevision = await context.dependencies.database
      .prepare(
        'SELECT r.number FROM deliveries d JOIN revisions r ON r.id=d.sent_revision_id WHERE d.id=?',
      )
      .bind(deliveryId)
      .first<{ number: number }>();
    expect(deliveryRevision?.number).toBe(2);
  });

  it('pushes a due delivery with the contract headers and body', async () => {
    const context = await createArticleContext({
      reviewSeverities: [1],
      httpResponses: [new Response('{}', { status: 201 })],
    });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: 'DELIVERY_TEST_SECRET',
      },
      context.cookie,
    );
    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    expect(delivery.status).toBe(201);
    const deliveryId = (await delivery.json()).id as string;
    await runScheduledTasks(context.dependencies);
    const request = context.httpClient.requests[0];
    expect(request.headers.get('Idempotency-Key')).toBe(deliveryId);
    expect(request.headers.get('Authorization')).toBe('Bearer delivery-secret');
    expect(await request.json()).toMatchObject({
      deliveryId,
      deliveryChannelId: context.channelId,
      title: 'Example Event 2026',
      body: '一行目\n二行目',
    });
  });

  it('does not send a Worker secret when stored credential reference is not delivery-scoped', async () => {
    const context = await createArticleContext({
      httpResponses: [new Response('{}', { status: 201 })],
    });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await context.dependencies.database
      .prepare(
        'INSERT INTO integrations (channel_id,mode,endpoint_url,credential_reference) VALUES (?,?,?,?)',
      )
      .bind(
        context.channelId,
        'push',
        'https://delivery.example.test/articles',
        'OPENAI_API_KEY',
      )
      .run();
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    await runScheduledTasks(context.dependencies);
    expect(context.httpClient.requests[0].headers.has('Authorization')).toBe(
      false,
    );
  });

  it('does not send a delivery credential to a different host', async () => {
    const context = await createArticleContext({
      httpResponses: [new Response('{}', { status: 201 })],
    });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://other.example.test/articles',
        credentialReference: 'DELIVERY_TEST_SECRET',
      },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    await runScheduledTasks(context.dependencies);
    expect(context.httpClient.requests[0].headers.has('Authorization')).toBe(
      false,
    );
  });

  it('retries failed push deliveries at 1, 5, and 15 minutes and mails Owners after failure', async () => {
    const context = await createArticleContext({
      reviewSeverities: [1],
      httpResponses: [
        new Response('{}', { status: 500 }),
        new Response('{}', { status: 500 }),
        new Response('{}', { status: 500 }),
        new Response('{}', { status: 500 }),
      ],
    });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: 'DELIVERY_TEST_SECRET',
      },
      context.cookie,
    );
    const delivery = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    const deliveryId = (await delivery.json()).id as string;
    await runScheduledTasks(context.dependencies);
    context.clock.advance(1);
    await runScheduledTasks(context.dependencies);
    context.clock.advance(5);
    await runScheduledTasks(context.dependencies);
    context.clock.advance(15);
    await runScheduledTasks(context.dependencies);
    expect(context.httpClient.requests).toHaveLength(4);
    const detail = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );
    expect(
      (await detail.json()).deliveries.find(
        (item: { id: string }) => item.id === deliveryId,
      ).status,
    ).toBe('failed');
    expect(
      context.mailSender.sent.some(
        (mail) => mail.to === initialAccounts.owner.email,
      ),
    ).toBe(true);
  });

  it('holds an unapproved latest revision and rejects edits and writer revisions after sending', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/revisions`,
      'POST',
      {
        title: '未承認変更',
        body: '本文',
        baseRevisionNumber: 1,
        lineEvidences: [],
      },
      context.cookie,
    );
    await runScheduledTasks(context.dependencies);
    const detail = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );
    expect((await detail.json()).deliveries[0].status).toBe('onHold');
    const sentContext = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      sentContext.app,
      `/api/tenants/example-corp/articles/${sentContext.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      sentContext.cookie,
    );
    await requestJson(
      sentContext.app,
      `/api/tenants/example-corp/delivery-channels/${sentContext.channelId}/integration`,
      'PUT',
      {
        mode: 'push',
        endpointUrl: 'https://delivery.example.test/articles',
        credentialReference: null,
      },
      sentContext.cookie,
    );
    await requestJson(
      sentContext.app,
      `/api/tenants/example-corp/articles/${sentContext.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: sentContext.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      sentContext.cookie,
    );
    await runScheduledTasks(sentContext.dependencies);
    expect(
      (
        await requestJson(
          sentContext.app,
          `/api/tenants/example-corp/articles/${sentContext.articleId}/revisions`,
          'POST',
          {
            title: '送信後変更',
            body: '本文',
            baseRevisionNumber: 1,
            lineEvidences: [],
          },
          sentContext.cookie,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await requestJson(
          sentContext.app,
          `/api/tenants/example-corp/articles/${sentContext.articleId}/writer-revisions`,
          'POST',
          {},
          sentContext.cookie,
        )
      ).status,
    ).toBe(409);
  });

  it('lists, marks sent, records results, and deduplicates a duplicate schedule', async () => {
    const context = await createArticleContext({ reviewSeverities: [1] });
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration`,
      'PUT',
      { mode: 'pull', endpointUrl: null, credentialReference: null },
      context.cookie,
    );
    const issued = await requestJson(
      context.app,
      `/api/tenants/example-corp/delivery-channels/${context.channelId}/integration/api-token`,
      'POST',
      {},
      context.cookie,
    );
    const token = (await issued.json()).apiToken as string;
    const first = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    const firstId = (await first.json()).id as string;
    const duplicate = await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/deliveries`,
      'POST',
      {
        deliveryChannelId: context.channelId,
        scheduledAt: '2026-12-24T00:00:00.000Z',
      },
      context.cookie,
    );
    expect((await duplicate.json()).id).toBe(firstId);
    const list = await context.app.request(
      '/api/delivery-integration/deliveries?limit=10&offset=0',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(list.status).toBe(200);
    deliveryPullResponseSchema.parse(await list.json());
    expectSuccess(
      await requestJson(
        context.app,
        `/api/delivery-integration/deliveries/${firstId}/sent`,
        'PUT',
        {},
        undefined,
        { Authorization: `Bearer ${token}` },
      ),
    );
    expectSuccess(
      await requestJson(
        context.app,
        `/api/delivery-integration/deliveries/${firstId}/results`,
        'PUT',
        { sentCount: 3, openCount: 2, clickCount: 1, applicationCount: 1 },
        undefined,
        { Authorization: `Bearer ${token}` },
      ),
    );
  });

  it('returns 403 for a role lacking the requested permission and 401 without a session', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験閲覧', permissions: ['seriesArticleView'] },
      ownerCookie,
    );
    const invitation = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'limited@example.test',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      ownerCookie,
    );
    const token = invitationTokenFromUrl(
      (await invitation.json()).invitationUrl,
    );
    const accepted = await requestJson(
      context.app,
      `/api/invitations/${token}/acceptance`,
      'POST',
      { name: '試験 閲覧', password: 'FixtureLimitedPassword2026!' },
    );
    await expectError(
      await context.app.request('/api/tenants/example-corp/writers', {
        headers: {
          Cookie: accepted.headers.get('set-cookie')?.split(';', 1)[0],
        },
      }),
      403,
    );
    await expectError(
      await context.app.request('/api/tenants/example-corp/series'),
      401,
    );
  });

  it('returns 404 across tenants and for an invisible series, 403 for suspension and foreign Origin', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const superCookie = await signIn(
      context.app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    expect(
      (
        await requestJson(
          context.app,
          '/api/admin/tenants',
          'POST',
          { name: '試験 第二テナント', slug: 'second-tenant' },
          superCookie,
        )
      ).status,
    ).toBe(201);
    await expectError(
      await context.app.request('/api/tenants/second-tenant/series', {
        headers: { Cookie: ownerCookie },
      }),
      404,
    );
    const channel = await requestJson(
      context.app,
      '/api/tenants/example-corp/delivery-channels',
      'POST',
      { name: '限定配信', readerDescription: '展示会読者' },
      ownerCookie,
    );
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '限定閲覧', permissions: ['seriesArticleView'] },
      ownerCookie,
    );
    const invitation = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'invisible@example.test',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      ownerCookie,
    );
    const token = invitationTokenFromUrl(
      (await invitation.json()).invitationUrl,
    );
    const accepted = await requestJson(
      context.app,
      `/api/invitations/${token}/acceptance`,
      'POST',
      { name: '試験 限定', password: 'FixtureInvisiblePassword2026!' },
    );
    const writer = await requestJson(
      context.app,
      '/api/tenants/example-corp/writers',
      'POST',
      { name: '試験 ライター', persona: '展示会を取材する' },
      ownerCookie,
    );
    const series = await requestJson(
      context.app,
      '/api/tenants/example-corp/series',
      'POST',
      {
        writerId: (await writer.json()).id,
        title: '限定連載',
        purpose: '確認',
        articleCount: 1,
        deliveryChannelIds: [(await channel.json()).id],
      },
      ownerCookie,
    );
    await expectError(
      await context.app.request(
        `/api/tenants/example-corp/series/${(await series.json()).id}`,
        {
          headers: {
            Cookie: accepted.headers.get('set-cookie')?.split(';', 1)[0],
          },
        },
      ),
      404,
    );
    await requestJson(
      context.app,
      '/api/admin/tenants/example-corp/status',
      'PUT',
      { status: 'suspended' },
      superCookie,
    );
    await expectError(
      await context.app.request('/api/tenants/example-corp/series', {
        headers: { Cookie: ownerCookie },
      }),
      403,
    );
    await expectError(
      await requestJson(
        context.app,
        '/api/session',
        'POST',
        {
          email: initialAccounts.owner.email,
          password: initialAccounts.owner.password,
        },
        undefined,
        { Origin: 'https://foreign.example.test' },
      ),
      403,
    );
  });
});

describe('operator error notifications', () => {
  it('keeps malformed session JSON as an internal-server-error without notifying the operator', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });

    const response = await context.app.request('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toBe(
      'text/plain; charset=UTF-8',
    );
    expect(await response.text()).toBe('Internal Server Error');
    expect(context.mailSender.sent).toHaveLength(0);
    const reports = await context.dependencies.database
      .prepare('SELECT id FROM operator_error_reports')
      .all<{ id: string }>();
    expect(reports.results).toHaveLength(0);
  });

  it('returns internal_error when recording an unexpected handler error fails', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });
    context.mailSender.send = async (mail) => {
      if (mail.to === initialAccounts.owner.email)
        throw new Error('mail service unavailable');
      context.mailSender.sent.push(mail);
    };
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (arguments_[0].startsWith('INSERT INTO operator_error_reports'))
              throw new Error('report database unavailable');
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });
    context.dependencies.database = database;
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      const response = await requestJson(
        context.app,
        '/api/password-reset-requests',
        'POST',
        { email: initialAccounts.owner.email },
      );

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'internal_error' }),
        }),
      );
      expect(consoleError).toHaveBeenCalled();
      expect(context.mailSender.sent).toHaveLength(0);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('records a SyntaxError raised while reading stored article data', async () => {
    const context = await createArticleContext();
    await context.dependencies.database
      .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        'revision-malformed-json',
        context.articleId,
        2,
        '保存済みタイトル',
        '保存済み本文',
        '{',
        initialAccounts.owner.email,
        null,
        null,
      )
      .run();

    const response = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'internal_error' }),
      }),
    );
    const reports = await context.dependencies.database
      .prepare('SELECT source FROM operator_error_reports')
      .all<{ source: string }>();
    expect(reports.results).toEqual([{ source: 'http-request' }]);
  });

  it('returns internal_error and records an unexpected handler error without notifying the operator', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });
    context.mailSender.send = async (mail) => {
      if (mail.to === initialAccounts.owner.email)
        throw new Error('mail service unavailable');
      context.mailSender.sent.push(mail);
    };

    const response = await requestJson(
      context.app,
      '/api/password-reset-requests',
      'POST',
      { email: initialAccounts.owner.email },
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'internal_error' }),
      }),
    );
    expect(context.mailSender.sent).toHaveLength(0);
    const reports = await context.dependencies.database
      .prepare('SELECT source FROM operator_error_reports')
      .all<{ source: string }>();
    expect(reports.results).toEqual([{ source: 'http-request' }]);
  });

  it.each([
    { name: 'null', body: null, code: 'invalid_request_body' },
    { name: 'empty object', body: {}, code: 'invalid_request' },
  ])(
    'rejects an invalid session $name without notifying the operator',
    async ({ body, code }) => {
      const context = await createTestingApp();
      Object.assign(context.dependencies, {
        operatorNotificationEmail: 'ops@example.com',
      });

      const response = await requestJson(
        context.app,
        '/api/session',
        'POST',
        body,
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code }),
        }),
      );
      expect(context.mailSender.sent).toHaveLength(0);
      const reports = await context.dependencies.database
        .prepare('SELECT source FROM operator_error_reports')
        .all<{ source: string }>();
      expect(reports.results).toHaveLength(0);
    },
  );

  it('rejects a JSON array password reset body without notifying the operator', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });

    const response = await requestJson(
      context.app,
      '/api/password-reset-requests',
      'POST',
      [],
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalid_request_body' }),
      }),
    );
    expect(context.mailSender.sent).toHaveLength(0);
    const reports = await context.dependencies.database
      .prepare('SELECT source FROM operator_error_reports')
      .all<{ source: string }>();
    expect(reports.results).toHaveLength(0);
  });

  it('keeps accepting a numeric password and email that origin/main accepted', async () => {
    const context = await createTestingApp();

    const session = await requestJson(context.app, '/api/session', 'POST', {
      email: initialAccounts.owner.email,
      password: 12345678,
    });
    expect(session.status).toBe(401);
    expect(await session.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalidCredentials' }),
      }),
    );

    const reset = await requestJson(
      context.app,
      '/api/password-reset-requests',
      'POST',
      { email: 12345678 },
    );
    expect(reset.status).toBe(202);
    expect(context.mailSender.sent).toHaveLength(0);
  });

  it('rejects a password reset body without an email without notifying the operator', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });

    const response = await requestJson(
      context.app,
      '/api/password-reset-requests',
      'POST',
      {},
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'invalid_request' }),
      }),
    );
    expect(context.mailSender.sent).toHaveLength(0);
    const reports = await context.dependencies.database
      .prepare('SELECT source FROM operator_error_reports')
      .all<{ source: string }>();
    expect(reports.results).toHaveLength(0);
  });

  it('does not notify the operator for an intentional not-found response', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });

    const response = await context.app.request('/api/not-found');

    expect(response.status).toBe(404);
    expect(context.mailSender.sent).toHaveLength(0);
  });

  it('keeps an invitation successful when invitation delivery fails and notifies the operator', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験招待役割', permissions: ['seriesArticleView'] },
      cookie,
    );
    context.mailSender.send = async (mail) => {
      if (mail.to === 'invitee@example.com')
        throw new Error('invitation mail unavailable');
      context.mailSender.sent.push(mail);
    };

    const response = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'invitee@example.com',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      cookie,
    );

    expect(response.status).toBe(201);
    expect((await response.json()).mailDelivered).toBe(false);
    expect(context.mailSender.sent).toHaveLength(1);
    expect(context.mailSender.sent[0]?.to).toBe('ops@example.com');
    expect(context.mailSender.sent[0]?.text).toContain('invitation-mail');
  });

  it('does not notify the operator when invitation delivery succeeds', async () => {
    const context = await createTestingApp();
    Object.assign(context.dependencies, {
      operatorNotificationEmail: 'ops@example.com',
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験送信役割', permissions: ['seriesArticleView'] },
      cookie,
    );

    const response = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'invitee@example.com',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      cookie,
    );

    expect(response.status).toBe(201);
    expect((await response.json()).mailDelivered).toBe(true);
    expect(context.mailSender.sent).toHaveLength(1);
    expect(context.mailSender.sent[0]?.to).toBe('invitee@example.com');
  });
});
