import { describe, expect, it, vi } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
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

const jsonRequest = (
  app: ReturnType<typeof import('./createApp').createApp>,
  path: string,
  method: string,
  body: unknown,
  cookie: string,
) =>
  app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });

type Fixture = { snapshot?: DatabaseSnapshot; writerIds: string[] };

const prepareFixture = (
  setup: (
    context: Awaited<ReturnType<typeof createTestingApp>>,
    cookie: string,
  ) => Promise<string[]>,
): Fixture => {
  const fixture: Fixture = { writerIds: [] };
  const preparation = createPreparation([
    async () => {
      const context = await createTestingApp();
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      fixture.writerIds = await setup(context, cookie);
      fixture.snapshot = await captureDatabaseSnapshot(
        context.dependencies.database,
      );
    },
  ]);
  registerPreparationHooks(preparation);
  return fixture;
};

const styleGuideStatusFixture = prepareFixture(async (context, cookie) => {
  const writerResponse = await jsonRequest(
    context.app,
    '/api/tenants/example-corp/writers',
    'POST',
    { name: '架空制作テストライター', persona: '展示会の学びを伝える' },
    cookie,
  );
  const writer = (await writerResponse.json()) as { id: string };
  await context.dependencies.database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind('guide-pending', writer.id, 1, '[]', 'draft')
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind('guide-done', writer.id, 2, '[]', 'draft')
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind('guide-confirmed', writer.id, 3, '[]', 'confirmed')
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(
      'job-pending',
      'styleGuide:guide-pending',
      'styleGuide',
      'guide-pending',
      'running',
      1,
      null,
      null,
      '2026-12-24T00:00:00.000Z',
      '2026-12-24T00:00:00.000Z',
    )
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(
      'job-done',
      'styleGuide:guide-done',
      'styleGuide',
      'guide-done',
      'done',
      3,
      null,
      null,
      '2026-12-24T00:00:00.000Z',
      '2026-12-24T00:00:00.000Z',
    )
    .run();
  return [writer.id];
});

const newestDraftAfterDoneJobFixture = prepareFixture(
  async (context, cookie) => {
    const writerResponse = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/writers',
      'POST',
      { name: '架空制作テストライター', persona: '展示会の学びを伝える' },
      cookie,
    );
    const writer = (await writerResponse.json()) as { id: string };
    await context.dependencies.database
      .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
      .bind(
        'guide-old',
        writer.id,
        1,
        JSON.stringify([{ aspect: '語調', policy: '既存', quote: '既存' }]),
        'draft',
      )
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
      .bind('guide-new', writer.id, 2, '[]', 'draft')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(
        'job-old',
        `styleGuide:guide-old`,
        'styleGuide',
        'guide-old',
        'done',
        0,
        null,
        null,
        '2026-12-24T00:00:00.000Z',
        '2026-12-24T00:00:00.000Z',
      )
      .run();
    return [writer.id];
  },
);

const newestDraftAfterExhaustedJobFixture = prepareFixture(
  async (context, cookie) => {
    const writerResponse = await jsonRequest(
      context.app,
      '/api/tenants/example-corp/writers',
      'POST',
      { name: '架空制作テストライター', persona: '展示会の学びを伝える' },
      cookie,
    );
    const writer = (await writerResponse.json()) as { id: string };
    await context.dependencies.database
      .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
      .bind(
        'guide-old',
        writer.id,
        1,
        JSON.stringify([{ aspect: '語調', policy: '既存', quote: '既存' }]),
        'draft',
      )
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
      .bind('guide-new', writer.id, 2, '[]', 'draft')
      .run();
    await context.dependencies.database
      .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(
        'job-old',
        `styleGuide:guide-old`,
        'styleGuide',
        'guide-old',
        'failed',
        3,
        null,
        '永続的に失敗',
        '2026-12-24T00:00:00.000Z',
        '2026-12-24T00:00:00.000Z',
      )
      .run();
    return [writer.id];
  },
);

const otherWriterBlockedFixture = prepareFixture(async (context, cookie) => {
  const firstWriterResponse = await jsonRequest(
    context.app,
    '/api/tenants/example-corp/writers',
    'POST',
    { name: '架空制作テストライター一', persona: '展示会の学びを伝える' },
    cookie,
  );
  const secondWriterResponse = await jsonRequest(
    context.app,
    '/api/tenants/example-corp/writers',
    'POST',
    { name: '架空制作テストライター二', persona: '展示会の記録を伝える' },
    cookie,
  );
  const firstWriter = (await firstWriterResponse.json()) as { id: string };
  const secondWriter = (await secondWriterResponse.json()) as { id: string };
  await context.dependencies.database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind('guide-blocking', firstWriter.id, 2, '[]', 'draft')
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind('guide-unblocked', secondWriter.id, 1, '[]', 'draft')
    .run();
  await context.dependencies.database
    .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(
      'job-blocking',
      `styleGuide:guide-blocking`,
      'styleGuide',
      'guide-blocking',
      'failed',
      3,
      null,
      '永続的に失敗',
      '2026-12-24T00:00:00.000Z',
      '2026-12-24T00:00:00.000Z',
    )
    .run();
  return [firstWriter.id, secondWriter.id];
});

describe('web operation API contracts', () => {
  it('returns the style guide job status for each draft guide', async () => {
    const context = await createTestingApp({
      databaseSnapshot: styleGuideStatusFixture.snapshot,
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const [writerId] = styleGuideStatusFixture.writerIds;

    const response = await context.app.request(
      `/api/tenants/example-corp/writers/${writerId}`,
      { headers: { Cookie: cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      styleGuides: Array<{
        id: string;
        styleGuideJob: { status: string } | null;
      }>;
    };
    expect(
      body.styleGuides.map((guide) => [guide.id, guide.styleGuideJob]),
    ).toEqual([
      ['guide-confirmed', null],
      ['guide-done', { status: 'done' }],
      ['guide-pending', { status: 'running' }],
    ]);
  });

  it('returns the role contract with typed permissions and fixed status', async () => {
    const context = await createTestingApp();
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const response = await context.app.request(
      '/api/tenants/example-corp/roles/owner',
      { headers: { Cookie: cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      permissions: unknown;
      fixed: unknown;
      tenantId: unknown;
    };
    expect(body.permissions).toEqual(
      expect.arrayContaining(['writerManagement']),
    );
    expect(body.fixed).toBe(true);
    expect(body.tenantId).toEqual(expect.any(String));
  });

  it('processes the newest empty draft when an older draft job is already done', async () => {
    const context = await createTestingApp({
      databaseSnapshot: newestDraftAfterDoneJobFixture.snapshot,
    });
    vi.spyOn(context.languageModel, 'complete').mockResolvedValue({
      output: {
        items: [
          { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
        ],
      },
      model: 'fake-model',
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 20,
    });
    await runScheduledTasks(context.dependencies);
    const generated = await context.dependencies.database
      .prepare('SELECT items FROM style_guides WHERE id=?')
      .bind('guide-new')
      .first<{ items: string }>();
    expect(JSON.parse(generated?.items ?? '[]')).not.toEqual([]);
  });

  it('processes the newest empty draft when an older draft job exhausted its attempts', async () => {
    const context = await createTestingApp({
      databaseSnapshot: newestDraftAfterExhaustedJobFixture.snapshot,
    });
    vi.spyOn(context.languageModel, 'complete').mockResolvedValue({
      output: {
        items: [
          { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
        ],
      },
      model: 'fake-model',
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 20,
    });
    await runScheduledTasks(context.dependencies);
    const generated = await context.dependencies.database
      .prepare('SELECT items FROM style_guides WHERE id=?')
      .bind('guide-new')
      .first<{ items: string }>();
    expect(JSON.parse(generated?.items ?? '[]')).not.toEqual([]);
  });

  it("does not let an exhausted guide job block another writer's lower-version draft", async () => {
    const context = await createTestingApp({
      databaseSnapshot: otherWriterBlockedFixture.snapshot,
    });
    vi.spyOn(context.languageModel, 'complete').mockResolvedValue({
      output: {
        items: [
          { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
        ],
      },
      model: 'fake-model',
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 20,
    });

    await runScheduledTasks(context.dependencies);

    const generated = await context.dependencies.database
      .prepare('SELECT items FROM style_guides WHERE id=?')
      .bind('guide-unblocked')
      .first<{ items: string }>();
    expect(JSON.parse(generated?.items ?? '[]')).not.toEqual([]);
  });
});
