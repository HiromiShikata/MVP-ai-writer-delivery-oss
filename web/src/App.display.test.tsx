import { cleanup, configure, render, within } from '@testing-library/react';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runScheduledTasks } from '../../src/runScheduledTasks';
import {
  createTestingApp,
  initialAccounts,
  signIn,
} from '../../src/testing/app';
import { App } from './App';
import { waitRendered } from './testing/waitRendered';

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
configure({ asyncUtilTimeout: 20000 });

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

async function responseJson<T>(response: Response): Promise<T> {
  return JSON.parse(await response.text()) as T;
}

async function seedDisplayContent() {
  const context = await createTestingApp();
  const cookie = await signIn(
    context.app,
    initialAccounts.owner.email,
    initialAccounts.owner.password,
  );
  const writerResponse = await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/writers`,
    'POST',
    { name: '架空制作ライター', persona: '架空制作株式会社の読者に伝える' },
    cookie,
  );
  const reviewerResponse = await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/reviewers`,
    'POST',
    {
      name: '架空制作品質レビュアー',
      viewpoint: '読者',
      instruction: '確認する',
    },
    cookie,
  );
  const channelResponse = await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/delivery-channels`,
    'POST',
    { name: '架空制作メール配信', readerDescription: '架空制作株式会社の読者' },
    cookie,
  );
  const writerId = (await responseJson<{ id: string }>(writerResponse)).id;
  const reviewerId = (await responseJson<{ id: string }>(reviewerResponse)).id;
  const channelId = (await responseJson<{ id: string }>(channelResponse)).id;
  const seriesResponse = await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/series`,
    'POST',
    {
      writerId,
      title: '架空制作株式会社の展示会連載',
      purpose: '架空制作株式会社の学びを届ける',
      articleCount: 1,
      deliveryChannelIds: [channelId],
    },
    cookie,
  );
  const seriesId = (await responseJson<{ id: string }>(seriesResponse)).id;
  await runScheduledTasks(context.dependencies);
  await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/series/${seriesId}/plan-approval`,
    'PUT',
    {},
    cookie,
  );
  await runScheduledTasks(context.dependencies);
  const articlesResponse = await context.app.request(
    `/api/tenants/${tenantSlug}/articles`,
    { headers: { Cookie: cookie } },
  );
  const articleId = (
    await responseJson<{ items: { id: string }[] }>(articlesResponse)
  ).items[0]?.id;
  if (!articleId) throw new Error('article seed failed');

  const database = context.dependencies.database;
  const revision = await database
    .prepare('SELECT id FROM revisions WHERE article_id=? AND number=1')
    .bind(articleId)
    .first<{ id: string }>();
  if (!revision) throw new Error('revision seed failed');
  const evidence = [
    {
      lineNumber: 1,
      sourceType: 'sourceMaterial',
      sourceId: null,
      quote: '架空制作株式会社の展示会メモ',
    },
    {
      lineNumber: 2,
      sourceType: 'none',
      sourceId: null,
      quote: '架空制作株式会社の編集方針',
    },
  ];
  await database
    .prepare('UPDATE revisions SET title=?,body=?,evidences=? WHERE id=?')
    .bind(
      '架空制作株式会社の展示会記事',
      '架空制作株式会社の一行目\n架空制作株式会社の二行目',
      JSON.stringify(evidence),
      revision.id,
    )
    .run();
  await database
    .prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?)')
    .bind(
      'display-review',
      revision.id,
      reviewerId,
      channelId,
      JSON.stringify([
        { lineNumber: 1, severity: 3, comment: '確認', suggestion: '維持' },
      ]),
      'findings',
    )
    .run();
  await database
    .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
    .bind(
      'display-style-guide',
      writerId,
      1,
      JSON.stringify([
        { aspect: '文末', policy: 'です・ます調', quote: '学びを届けます。' },
      ]),
      'confirmed',
    )
    .run();
  await database
    .prepare('UPDATE articles SET status=? WHERE id=?')
    .bind('awaitingApproval', articleId)
    .run();
  await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/articles/${articleId}/approval`,
    'PUT',
    { revisionNumber: 1 },
    cookie,
  );
  await requestJson(
    context.app,
    `/api/tenants/${tenantSlug}/articles/${articleId}/deliveries`,
    'POST',
    { deliveryChannelId: channelId, scheduledAt: '2026-12-31T12:00:00.000Z' },
    cookie,
  );
  await database
    .prepare('UPDATE articles SET status=? WHERE id=?')
    .bind('awaitingApproval', articleId)
    .run();
  return {
    ...context,
    cookie,
    writerId,
    reviewerName: '架空制作品質レビュアー',
    seriesId,
    articleId,
    channelName: '架空制作メール配信',
  };
}

function installRealFetch(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  cookie: string,
) {
  const realFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'https://writer.example.test');
    return app.request(url.pathname + url.search, {
      ...init,
      headers: { ...(init?.headers ?? {}), Cookie: cookie },
    });
  };
  window.fetch = realFetch;
  globalThis.fetch = realFetch;
}

async function renderScreen(
  context: Awaited<ReturnType<typeof seedDisplayContent>>,
  path: string,
) {
  cleanup();
  installRealFetch(context.app, context.cookie);
  window.history.pushState({}, '', path);
  render(<App />);
  await waitRendered(() =>
    expect(document.body.textContent).not.toContain('読み込み中'),
  );
  return within(document.body);
}

describe(
  'display defects against the real D1 application',
  { concurrent: false },
  () => {
    let context: Awaited<ReturnType<typeof seedDisplayContent>>;
    beforeAll(async () => {
      context = await seedDisplayContent();
    });
    afterAll(() => cleanup());

    it('shows revision body lines together with their evidence', async () => {
      const screen = await renderScreen(
        context,
        `/${tenantSlug}/articles/${context.articleId}?tab=revision&revision=1`,
      );
      expect(screen.getByText('架空制作株式会社の一行目')).toBeInTheDocument();
      expect(screen.getByText('架空制作株式会社の二行目')).toBeInTheDocument();
      expect(
        screen.getByText('架空制作株式会社の展示会メモ'),
      ).toBeInTheDocument();
      expect(
        screen.getByText('架空制作株式会社の編集方針'),
      ).toBeInTheDocument();
    });

    it('shows reviewer names in article reviews', async () => {
      const screen = await renderScreen(
        context,
        `/${tenantSlug}/articles/${context.articleId}?tab=reviews`,
      );
      expect(screen.getByText(context.reviewerName)).toBeInTheDocument();
    });

    it('shows confirmed style guides as readable Japanese rows', async () => {
      const screen = await renderScreen(
        context,
        `/${tenantSlug}/writers/${context.writerId}?tab=style-guide&version=1`,
      );
      expect(screen.getByText('文末')).toBeInTheDocument();
      expect(screen.getByText('です・ます調')).toBeInTheDocument();
      expect(screen.getByText('学びを届けます。')).toBeInTheDocument();
      expect(screen.queryByText(/\{"aspect"/)).not.toBeInTheDocument();
    });

    it('shows writer and delivery channel names in the series list', async () => {
      const screen = await renderScreen(context, `/${tenantSlug}/series`);
      expect(screen.getByText('架空制作ライター')).toBeInTheDocument();
      expect(screen.getByText(context.channelName)).toBeInTheDocument();
    });

    it('shows the series title in the article list', async () => {
      const screen = await renderScreen(context, `/${tenantSlug}/articles`);
      expect(
        screen.getByText('架空制作株式会社の展示会連載'),
      ).toBeInTheDocument();
    });

    it('shows the article title and Japanese status in delivery list and calendar', async () => {
      const list = await renderScreen(
        context,
        `/${tenantSlug}/deliveries?view=list`,
      );
      expect(
        list.getByText('架空制作株式会社の展示会記事'),
      ).toBeInTheDocument();
      expect(list.getByText('予約済み')).toBeInTheDocument();
      const calendar = await renderScreen(
        context,
        `/${tenantSlug}/deliveries?view=calendar&month=2026-12`,
      );
      expect(
        calendar.getByText('架空制作株式会社の展示会記事'),
      ).toBeInTheDocument();
      expect(calendar.getByText('予約済み')).toBeInTheDocument();
    });

    it('shows the tenant name in the account header selector', async () => {
      const screen = await renderScreen(context, '/account');
      expect(screen.getByText('架空制作株式会社')).toBeInTheDocument();
      expect(screen.queryByText('account')).not.toBeInTheDocument();
    });

    it('approves an awaiting article and persists the approved state', async () => {
      const screen = await renderScreen(
        context,
        `/${tenantSlug}/articles/${context.articleId}?tab=revision&revision=1`,
      );
      const approveButton = screen.getByRole('button', { name: '承認' });
      expect(approveButton).toBeInTheDocument();
      approveButton.click();
      await waitRendered(async () => {
        const response = await context.app.request(
          `/api/tenants/${tenantSlug}/articles/${context.articleId}`,
          { headers: { Cookie: context.cookie } },
        );
        const detail = await responseJson<{ article: { status: string } }>(
          response,
        );
        expect(detail.article.status).toBe('approved');
      });
    });
  },
);
