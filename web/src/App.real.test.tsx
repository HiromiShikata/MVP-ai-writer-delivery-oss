import {
  cleanup,
  configure,
  fireEvent,
  render,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JSDOM } from 'jsdom';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { runScheduledTasks } from '../../src/runScheduledTasks';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  initialAccounts,
  signIn,
  type DatabaseSnapshot,
} from '../../src/testing/app';
import {
  completePreparation,
  createPreparation,
  registerPreparationHooks,
} from '../../src/testing/preparation';
import { App } from './App';
import { pendingRequests, waitRendered } from './testing/waitRendered';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://writer.example.test/login',
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});
Object.assign(globalThis, {
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent,
  FormData: dom.window.FormData,
});
dom.window.HTMLElement.prototype.attachEvent = () => undefined;
dom.window.HTMLElement.prototype.detachEvent = () => undefined;

const tenantSlug = 'example-corp';
const asyncUtilTimeout = 20000;
configure({ asyncUtilTimeout });

const invitationTokenFromUrl = (invitationUrl: string) => {
  const token = new URL(invitationUrl).pathname
    .split('/')
    .filter(Boolean)
    .at(-1);
  if (!token) throw new Error('invitation token was not included in the URL');
  return token;
};

async function requestJson(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  path: string,
  method: string,
  body: unknown,
  cookie: string,
) {
  return app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });
}

async function responseJson<T>(response: Response, label: string): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${label} status=${response.status} body=${text}`);
  }
}

async function readJson<T>(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  path: string,
  cookie: string,
  label: string,
): Promise<T> {
  return responseJson(
    await app.request(path, { headers: { Cookie: cookie } }),
    label,
  );
}

async function renderRealScreen(
  context: Awaited<ReturnType<typeof seedContent>>,
  path: string,
) {
  cleanup();
  const failedRequests = installRealFetch(context.app, context.cookie);
  window.history.pushState({}, '', path);
  render(<App />);
  return failedRequests;
}

async function expectNoFailedRequests(
  failedRequests: { path: string; status: number }[],
) {
  await waitRendered(() => expect(failedRequests).toEqual([]));
}

function renderedScreen() {
  return within(document.body);
}

async function changeField(label: string, value: string) {
  const field = await waitRendered(() =>
    renderedScreen().getByLabelText(label),
  );
  const user = userEvent.setup({ document: window.document });
  await user.clear(field);
  await user.type(field, value);
  await waitRendered(() => expect(field).toHaveValue(value));
}

async function selectField(label: string, value: string) {
  const field = await waitRendered(() =>
    renderedScreen().getByLabelText(label),
  );
  await waitRendered(() =>
    expect(field.querySelectorAll('option').length).toBeGreaterThan(0),
  );
  await userEvent
    .setup({ document: window.document })
    .selectOptions(field, value);
  await waitRendered(() => expect(field).toHaveValue(value));
}

async function waitForSelectedOption(label: string, optionName: string) {
  const field = await waitRendered(() =>
    renderedScreen().getByLabelText(label),
  );
  await waitRendered(() => expect(field).toHaveDisplayValue(optionName));
}

async function waitForCheckedBox(name: RegExp) {
  const checkbox = await waitRendered(() =>
    renderedScreen().getByRole('checkbox', { name }),
  );
  await waitRendered(() => expect(checkbox).toBeChecked());
}

type SeededContent = {
  cookie: string;
  writerId: string;
  reviewerId: string;
  sourceMaterialId: string;
  channelId: string;
  seriesId: string;
  articleId: string;
  userId: string;
  roleId: string;
};

const createSeedPreparation = () => {
  const parts: {
    context?: Awaited<ReturnType<typeof createTestingApp>>;
    cookie?: string;
    writerId?: string;
    reviewerId?: string;
    sourceMaterialId?: string;
    channelId?: string;
    seriesId?: string;
    articleId?: string;
    snapshot?: DatabaseSnapshot;
    userId?: string;
    roleId?: string;
  } = {};
  function need<T>(value: T | undefined, name: string): T {
    if (value === undefined) throw new Error(`${name} is not seeded yet`);
    return value;
  }
  const steps = [
    async () => {
      parts.context = await createTestingApp();
    },
    async () => {
      parts.cookie = await signIn(
        need(parts.context, 'context').app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const owner = await need(parts.context, 'context')
        .dependencies.database.prepare('SELECT id FROM users WHERE email=?')
        .bind(initialAccounts.owner.email)
        .first<{ id: string }>();
      parts.userId = need(owner ? owner.id : undefined, 'owner user');
      const role = await need(parts.context, 'context')
        .dependencies.database.prepare(
          'SELECT role_id AS id FROM user_roles WHERE user_id=?',
        )
        .bind(parts.userId)
        .first<{ id: string }>();
      parts.roleId = need(role ? role.id : undefined, 'owner role');
    },
    async () => {
      const context = need(parts.context, 'context');
      const cookie = need(parts.cookie, 'cookie');
      const writer = await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/writers`,
        'POST',
        { name: '展示会ライター', persona: '展示会の学びを伝える' },
        cookie,
      );
      const reviewer = await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/reviewers`,
        'POST',
        {
          name: '品質レビュアー',
          viewpoint: '読者',
          instruction: '根拠を確認する',
        },
        cookie,
      );
      await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/roles`,
        'POST',
        { name: '記事担当', permissions: [] },
        cookie,
      );
      const sourceMaterial = await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/source-materials`,
        'POST',
        {
          kind: 'exhibition',
          title: 'Example Event 2026',
          source: '架空制作株式会社の展示会メモ',
          body: '展示会で得た学びをメールマガジンにする。',
        },
        cookie,
      );
      const channel = await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/delivery-channels`,
        'POST',
        {
          name: '架空制作メールマガジン',
          readerDescription: '展示会に関心のある読者',
        },
        cookie,
      );
      parts.writerId = (
        await responseJson<{ id: string }>(writer, 'writer')
      ).id;
      parts.reviewerId = (
        await responseJson<{ id: string }>(reviewer, 'reviewer')
      ).id;
      parts.sourceMaterialId = (
        await responseJson<{ id: string }>(sourceMaterial, 'source')
      ).id;
      parts.channelId = (
        await responseJson<{ id: string }>(channel, 'channel')
      ).id;
    },
    async () => {
      const context = need(parts.context, 'context');
      const series = await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/series`,
        'POST',
        {
          writerId: need(parts.writerId, 'writerId'),
          title: '展示会の学び',
          purpose: '展示会の学びを届ける',
          articleCount: 1,
          deliveryChannelIds: [need(parts.channelId, 'channelId')],
        },
        need(parts.cookie, 'cookie'),
      );
      parts.seriesId = (
        await responseJson<{ id: string }>(series, 'series')
      ).id;
      await runScheduledTasks(context.dependencies);
    },
    async () => {
      const context = need(parts.context, 'context');
      await requestJson(
        context.app,
        `/api/tenants/${tenantSlug}/series/${need(parts.seriesId, 'seriesId')}/plan-approval`,
        'PUT',
        {},
        need(parts.cookie, 'cookie'),
      );
      await runScheduledTasks(context.dependencies);
    },
    async () => {
      const context = need(parts.context, 'context');
      const articles = await context.app.request(
        `/api/tenants/${tenantSlug}/articles`,
        { headers: { Cookie: need(parts.cookie, 'cookie') } },
      );
      parts.articleId = (
        await responseJson<{ items: { id: string }[] }>(articles, 'articles')
      ).items[0]?.id;
      if (!parts.articleId) throw new Error('article seed failed');
    },
    async () => {
      parts.snapshot = await captureDatabaseSnapshot(
        need(parts.context, 'context').dependencies.database,
      );
    },
  ];
  const seeded = (): {
    snapshot: DatabaseSnapshot;
    content: SeededContent;
  } => ({
    snapshot: need(parts.snapshot, 'snapshot'),
    content: {
      cookie: need(parts.cookie, 'cookie'),
      writerId: need(parts.writerId, 'writerId'),
      reviewerId: need(parts.reviewerId, 'reviewerId'),
      sourceMaterialId: need(parts.sourceMaterialId, 'sourceMaterialId'),
      channelId: need(parts.channelId, 'channelId'),
      seriesId: need(parts.seriesId, 'seriesId'),
      articleId: need(parts.articleId, 'articleId'),
      userId: need(parts.userId, 'userId'),
      roleId: need(parts.roleId, 'roleId'),
    },
  });
  return { preparation: createPreparation(steps), seeded };
};

const seedPreparation = createSeedPreparation();

async function seedContent() {
  await completePreparation(seedPreparation.preparation);
  const seed = seedPreparation.seeded();
  return {
    ...(await createTestingApp({ databaseSnapshot: seed.snapshot })),
    ...seed.content,
  };
}

async function seedAdminContent() {
  const context = await seedContent();
  const cookie = await signIn(
    context.app,
    initialAccounts.superAdmin.email,
    initialAccounts.superAdmin.password,
  );
  return { ...context, cookie };
}

function installRealFetch(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  cookie: string,
) {
  const failedRequests: { path: string; status: number }[] = [];
  const realFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    pendingRequests.count += 1;
    try {
      const url = new URL(String(input), 'https://writer.example.test');
      const response = await app.request(url.pathname + url.search, {
        ...init,
        headers: { ...(init?.headers ?? {}), Cookie: cookie },
      });
      if (response.status >= 400 && url.pathname !== '/api/session')
        failedRequests.push({ path: url.pathname, status: response.status });
      return response;
    } finally {
      pendingRequests.count -= 1;
    }
  };
  window.fetch = realFetch;
  globalThis.fetch = realFetch;
  return failedRequests;
}

describe('approved application URLs against the real D1 application', () => {
  let context: Awaited<ReturnType<typeof seedContent>>;
  registerPreparationHooks(seedPreparation.preparation);
  beforeEach(async () => {
    context = await seedContent();
  });
  afterAll(() => cleanup());

  const screens = [
    [`/${tenantSlug}/series`, '展示会の学び'],
    [`/${tenantSlug}/series/new`, '連載'],
    [`/${tenantSlug}/series/:seriesId?tab=plan`, '展示会の学び'],
    [`/${tenantSlug}/series/:seriesId?tab=articles`, '展示会の学び'],
    [`/${tenantSlug}/articles`, 'Example Event 2026'],
    [
      `/${tenantSlug}/articles/:articleId?tab=revision&revision=1`,
      'Example Event 2026',
    ],
    [
      `/${tenantSlug}/articles/:articleId?tab=reviews&delivery-channel=:channelId`,
      'Example Event 2026',
    ],
    [`/${tenantSlug}/articles/:articleId?tab=deliveries`, 'Example Event 2026'],
    [`/${tenantSlug}/articles/:articleId/deliveries/new`, '配信'],
    [`/${tenantSlug}/writers`, '展示会ライター'],
    [`/${tenantSlug}/writers/new`, 'ライター'],
    [
      `/${tenantSlug}/writers/:writerId?tab=style-reference-articles`,
      '展示会ライター',
    ],
    [
      `/${tenantSlug}/writers/:writerId?tab=style-guide&version=1`,
      '展示会ライター',
    ],
    [`/${tenantSlug}/reviewers`, '品質レビュアー'],
    [`/${tenantSlug}/reviewers/new`, 'レビュアー'],
    [`/${tenantSlug}/reviewers/:reviewerId`, '品質レビュアー'],
    [`/${tenantSlug}/source-materials`, 'Example Event 2026'],
    [`/${tenantSlug}/source-materials/new`, '素材'],
    [`/${tenantSlug}/source-materials/:sourceMaterialId`, 'Example Event 2026'],
    [`/${tenantSlug}/deliveries?view=list`, '配信一覧'],
    [`/${tenantSlug}/deliveries?view=calendar&month=2026-12`, '配信'],
    ['/account', '試験 所有者'],
    [`/${tenantSlug}/users`, '試験 所有者'],
    [`/${tenantSlug}/users/new`, 'ユーザー'],
    [`/${tenantSlug}/users/:userId?tab=roles`, '試験 所有者'],
    [`/${tenantSlug}/roles`, 'Owner'],
    [`/${tenantSlug}/roles/new`, 'ロール'],
    [`/${tenantSlug}/roles/:roleId?tab=permissions`, 'Owner'],
    [`/${tenantSlug}/delivery-channels`, '架空制作メールマガジン'],
    [`/${tenantSlug}/delivery-channels/new`, 'デリバリーチャネル'],
    [
      `/${tenantSlug}/delivery-channels/:channelId?tab=delivery-channel-integration`,
      '架空制作メールマガジン',
    ],
    ['/admin/tenants', '架空制作株式会社'],
    ['/admin/tenants/new', 'テナント'],
    ['/admin/tenants/:slug?tab=users', '架空制作株式会社'],
    ['/admin/llm-usages', 'LLM'],
  ] as const;

  it.each(screens)(
    'renders approved screen %s with real data',
    async (path, record) => {
      const screenContext = path.startsWith('/admin/')
        ? await seedAdminContent()
        : context;
      const resolvedPath = path
        .replace(':seriesId', screenContext.seriesId)
        .replace(':articleId', screenContext.articleId)
        .replace(':writerId', screenContext.writerId)
        .replace(':reviewerId', screenContext.reviewerId)
        .replace(':sourceMaterialId', screenContext.sourceMaterialId)
        .replace(':channelId', screenContext.channelId)
        .replace(':userId', screenContext.userId)
        .replace(':roleId', screenContext.roleId)
        .replace(':slug', tenantSlug);
      cleanup();
      const failedRequests = installRealFetch(
        screenContext.app,
        screenContext.cookie,
      );
      window.history.pushState({}, '', resolvedPath);
      render(<App />);
      const renderedScreen = within(document.body);
      expect(
        (
          await waitRendered(() =>
            renderedScreen.getAllByText(record, { exact: false }),
          )
        ).length,
      ).toBeGreaterThan(0);
      await waitRendered(() => expect(failedRequests).toEqual([]));
    },
  );

  it('creates a series from the contract screen and persists it', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/series/new`,
    );
    await changeField('題名', '展示会の次の一手');
    await changeField('目的', '展示会の学びを届ける');
    await waitForSelectedOption('ライター', '展示会ライター');
    await waitForCheckedBox(/架空制作メールマガジン/);
    fireEvent.click(
      renderedScreen().getByRole('button', { name: '連載を作成' }),
    );
    await waitRendered(async () => {
      const series = await readJson<{ items: { title: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/series`,
        context.cookie,
        'series list after creation',
      );
      expect(
        series.items.some((item) => item.title === '展示会の次の一手'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('approves a series plan and runs scheduled tasks from the contract screen', async () => {
    const series = await requestJson(
      context.app,
      `/api/tenants/${tenantSlug}/series`,
      'POST',
      {
        writerId: context.writerId,
        title: '展示会の実装計画',
        purpose: '計画承認から執筆まで進める',
        articleCount: 1,
        deliveryChannelIds: [context.channelId],
      },
      context.cookie,
    );
    const seriesId = (await responseJson<{ id: string }>(series, 'flow series'))
      .id;
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/series/${seriesId}?tab=plan`,
    );
    fireEvent.click(
      await waitRendered(() =>
        renderedScreen().getByRole('button', { name: '計画を承認' }),
      ),
    );
    await waitRendered(async () => {
      const detail = await readJson<{ series: { planStatus: string } }>(
        context.app,
        `/api/tenants/${tenantSlug}/series/${seriesId}`,
        context.cookie,
        'series after plan approval',
      );
      expect(detail.series.planStatus).toBe('approved');
    });
    await runScheduledTasks(context.dependencies);
    const articles = await readJson<{ items: { id: string }[] }>(
      context.app,
      `/api/tenants/${tenantSlug}/articles`,
      context.cookie,
      'articles after scheduled tasks',
    );
    expect(articles.items.length).toBeGreaterThan(0);
    await expectNoFailedRequests(failedRequests);
  });

  it('approves an article from the contract screen and persists the approved state', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/articles/${context.articleId}?tab=revision&revision=1`,
    );
    fireEvent.click(
      await waitRendered(() =>
        renderedScreen().getByRole('button', { name: '承認' }),
      ),
    );
    await waitRendered(async () => {
      const detail = await readJson<{ article: { status: string } }>(
        context.app,
        `/api/tenants/${tenantSlug}/articles/${context.articleId}`,
        context.cookie,
        'article after approval',
      );
      expect(detail.article.status).toBe('approved');
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('schedules a delivery from the contract screen and persists the schedule', async () => {
    await requestJson(
      context.app,
      `/api/tenants/${tenantSlug}/articles/${context.articleId}/approval`,
      'PUT',
      { revisionNumber: 1 },
      context.cookie,
    );
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/articles/${context.articleId}/deliveries/new`,
    );
    await selectField('デリバリーチャネル', context.channelId);
    await changeField('日時（日本時間）', '2026-12-31T12:00');
    fireEvent.click(renderedScreen().getByRole('button', { name: '予約する' }));
    await waitRendered(async () => {
      const detail = await readJson<{ deliveries: { status: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/articles/${context.articleId}`,
        context.cookie,
        'article after delivery scheduling',
      );
      expect(
        detail.deliveries.some((delivery) => delivery.status === 'scheduled'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('saves an edited article revision from the contract screen', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/articles/${context.articleId}?tab=revision&revision=1`,
    );
    fireEvent.click(
      await waitRendered(() =>
        renderedScreen().getByRole('button', { name: '直す' }),
      ),
    );
    await changeField('題名', '展示会の学びを更新');
    await changeField('本文', '更新した本文');
    fireEvent.click(
      renderedScreen().getByRole('button', { name: '新しい版を保存' }),
    );
    await waitRendered(async () => {
      const detail = await readJson<{ revisions: { title: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/articles/${context.articleId}`,
        context.cookie,
        'article after edit',
      );
      expect(
        detail.revisions.some(
          (revision) => revision.title === '展示会の学びを更新',
        ),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('requests a writer revision from the contract screen and creates a job', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/articles/${context.articleId}?tab=revision&revision=1`,
    );
    fireEvent.click(
      await waitRendered(() =>
        renderedScreen().getByRole('button', {
          name: 'ライターに直させる',
        }),
      ),
    );
    expect(
      await waitRendered(() =>
        renderedScreen().getByText(/ジョブを作成しました/),
      ),
    ).toBeInTheDocument();
    await expectNoFailedRequests(failedRequests);
  });

  it('creates a writer through the contract screen and shows it in the API', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/writers/new`,
    );
    await changeField('名前', '追加ライター');
    await changeField('人物像', '展示会を整理する');
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const writers = await readJson<{ items: { name: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/writers`,
        context.cookie,
        'writers after creation',
      );
      expect(
        writers.items.some((writer) => writer.name === '追加ライター'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('creates a reviewer through the contract screen and shows it in the API', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/reviewers/new`,
    );
    await changeField('名前', '追加レビュアー');
    await changeField('観点', '事実');
    await changeField('点検の指示文', '素材との一致を確認する');
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const reviewers = await readJson<{ items: { name: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/reviewers`,
        context.cookie,
        'reviewers after creation',
      );
      expect(
        reviewers.items.some((reviewer) => reviewer.name === '追加レビュアー'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('creates source material through the contract screen and shows it in the API', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/source-materials/new`,
    );
    for (const [label, value] of [
      ['種類', 'exhibition'],
      ['題', '追加の展示会メモ'],
      ['出典', '社内メモ'],
      ['内容', '新しい根拠'],
    ])
      await changeField(label, value);
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const materials = await readJson<{ items: { title: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/source-materials`,
        context.cookie,
        'source materials after creation',
      );
      expect(
        materials.items.some(
          (material) => material.title === '追加の展示会メモ',
        ),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('creates a role through the contract screen and shows it in the API', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/roles/new`,
    );
    await changeField('名前', '展示会編集者');
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const roles = await readJson<{ items: { name: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/roles`,
        context.cookie,
        'roles after creation',
      );
      expect(roles.items.some((role) => role.name === '展示会編集者')).toBe(
        true,
      );
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('invites and accepts a user through the contract screens', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/users/new`,
    );
    await changeField('メール', 'new-writer@example.test');
    await waitForSelectedOption('ロール', '記事担当');
    await waitForCheckedBox(/架空制作メールマガジン/);
    fireEvent.click(
      renderedScreen().getByRole('button', { name: '招待を送る' }),
    );
    await waitRendered(() =>
      expect(context.mailSender.sent.length).toBeGreaterThan(0),
    );
    const invitation = context.mailSender.sent.at(-1);
    if (!invitation) throw new Error('invitation mail was not sent');
    const token = invitationTokenFromUrl(invitation.text);
    await renderRealScreen(context, `/invitations/${token}`);
    await changeField('名前', '試験 執筆者');
    await changeField('パスワード', 'FixtureWriterPassword2026!');
    fireEvent.click(
      renderedScreen().getByRole('button', { name: '招待を受け入れる' }),
    );
    await waitRendered(async () => {
      const users = await readJson<{ items: { email: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/users`,
        context.cookie,
        'users after invitation acceptance',
      );
      expect(
        users.items.some((user) => user.email === 'new-writer@example.test'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('creates a delivery channel and saves its integration through contract screens', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/delivery-channels/new`,
    );
    await changeField('名前', '展示会フォローアップ');
    await changeField('読者への説明', '展示会後の読者');
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const channels = await readJson<{ items: { name: string }[] }>(
        context.app,
        `/api/tenants/${tenantSlug}/delivery-channels`,
        context.cookie,
        'channels after creation',
      );
      expect(
        channels.items.some(
          (channel) => channel.name === '展示会フォローアップ',
        ),
      ).toBe(true);
    });
    await renderRealScreen(
      context,
      `/${tenantSlug}/delivery-channels/${context.channelId}?tab=delivery-channel-integration`,
    );
    await changeField(
      'エンドポイント URL',
      'https://delivery.example.test/webhook',
    );
    await changeField('認証情報の保存先', 'DELIVERY_TEST_SECRET');
    fireEvent.click(renderedScreen().getByRole('button', { name: '保存' }));
    await waitRendered(async () => {
      const detail = await readJson<{ integration: { endpointUrl: string } }>(
        context.app,
        `/api/tenants/${tenantSlug}/delivery-channels/${context.channelId}`,
        context.cookie,
        'channel integration after save',
      );
      expect(detail.integration.endpointUrl).toBe(
        'https://delivery.example.test/webhook',
      );
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('creates a tenant and owner invitation from the admin contract screen', async () => {
    const adminContext = await createTestingApp();
    const adminCookie = await signIn(
      adminContext.app,
      initialAccounts.superAdmin.email,
      initialAccounts.superAdmin.password,
    );
    const failedRequests = installRealFetch(adminContext.app, adminCookie);
    cleanup();
    window.history.pushState({}, '', '/admin/tenants/new');
    render(<App />);
    await changeField('名前', '架空制作検証テナント');
    await changeField('識別子', 'example-test-corp');
    fireEvent.click(renderedScreen().getByRole('button', { name: '作成' }));
    await waitRendered(async () => {
      const tenants = await readJson<{ items: { slug: string }[] }>(
        adminContext.app,
        '/api/admin/tenants',
        adminCookie,
        'tenants after creation',
      );
      expect(
        tenants.items.some((tenant) => tenant.slug === 'example-test-corp'),
      ).toBe(true);
    });
    await expectNoFailedRequests(failedRequests);
  });

  it('requests a password reset from the public contract screen and sends mail', async () => {
    const failedRequests = await renderRealScreen(context, '/password-reset');
    await changeField('メールアドレス', initialAccounts.owner.email);
    fireEvent.click(
      renderedScreen().getByRole('button', { name: '再設定メールを送る' }),
    );
    await waitRendered(() =>
      expect(
        renderedScreen().getByText('再設定メールを送信しました'),
      ).toBeInTheDocument(),
    );
    expect(context.mailSender.sent.at(-1)?.to).toBe(
      initialAccounts.owner.email,
    );
    await expectNoFailedRequests(failedRequests);
  });

  it('logs out from the application shell and invalidates the session', async () => {
    const failedRequests = await renderRealScreen(
      context,
      `/${tenantSlug}/series`,
    );
    await waitRendered(() => renderedScreen().getByText('展示会の学び'));
    fireEvent.click(
      await waitRendered(() =>
        renderedScreen().getByText(initialAccounts.owner.name),
      ),
    );
    fireEvent.click(
      renderedScreen().getByRole('button', { name: 'ログアウト' }),
    );
    await waitRendered(async () => {
      const session = await context.app.request('/api/session', {
        headers: { Cookie: context.cookie },
      });
      expect(session.status).toBe(401);
    });
    await expectNoFailedRequests(failedRequests);
  });
});
