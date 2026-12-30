import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { waitRendered } from '../testing/waitRendered';
import { warmUpScreen } from '../testing/warmUpScreen';

const session = {
  user: {
    id: 'user-1',
    name: '試験利用者',
    email: 'writer@example.test',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: '架空制作株式会社',
        roleNames: ['編集者'],
        permissions: [
          'seriesArticleView',
          'seriesArticleEdit',
          'articleApproval',
          'deliveryScheduling',
        ],
        deliveryChannelIds: ['channel-1', 'channel-2'],
        isOwner: false,
      },
    ],
  },
};

const articleDetail = {
  article: {
    id: 'article-1',
    title: '最新の題名',
    status: 'awaitingApproval',
    seriesTitle: '展示会レポート',
  },
  revisions: [
    {
      id: 'revision-1',
      articleId: 'article-1',
      number: 1,
      title: '初版の題名',
      body: '初版の本文',
      lineEvidences: [],
      createdByUserId: 'user-1',
      approvedBy: null,
      approvedAt: null,
    },
    {
      id: 'revision-2',
      articleId: 'article-1',
      number: 2,
      title: '最新の題名',
      body: '最新版の本文',
      lineEvidences: [],
      createdByUserId: 'user-1',
      approvedBy: null,
      approvedAt: null,
    },
  ],
  reviews: [
    {
      articleRevisionId: 'revision-1',
      reviewerId: 'reviewer-1',
      deliveryChannelId: 'channel-1',
      lineComments: [
        {
          lineNumber: 1,
          severity: 5,
          comment: '初版の指摘',
          suggestion: '初版の修正',
        },
      ],
      result: 'findings',
    },
    {
      articleRevisionId: 'revision-2',
      reviewerId: 'reviewer-1',
      deliveryChannelId: 'channel-1',
      lineComments: [
        {
          lineNumber: 1,
          severity: 2,
          comment: '最新版の指摘',
          suggestion: '最新版の修正',
        },
      ],
      result: 'findings',
    },
  ],
  deliveries: [],
  deliveryChannels: [
    { id: 'channel-1', name: 'メール配信' },
    { id: 'channel-2', name: 'SNS配信' },
  ],
  reviewers: [{ id: 'reviewer-1', name: '試験レビュアー' }],
};

const emptyRevisionArticleDetail = {
  ...articleDetail,
  article: { ...articleDetail.article, id: 'article-empty' },
  revisions: [],
};

const channels = {
  items: [
    { id: 'channel-1', name: 'メール配信' },
    { id: 'channel-2', name: 'SNS配信' },
  ],
  total: 2,
};

const installFetch = () => {
  const requests: { path: string; method: string; body: string | null }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://writer.example.test');
      requests.push({
        path: url.pathname,
        method: init?.method ?? 'GET',
        body: init?.body ? String(init.body) : null,
      });
      if (url.pathname === '/api/session')
        return new Response(JSON.stringify(session));
      if (url.pathname.endsWith('/articles/article-empty'))
        return new Response(JSON.stringify(emptyRevisionArticleDetail));
      if (url.pathname.endsWith('/articles/article-1'))
        return new Response(JSON.stringify(articleDetail));
      if (url.pathname.endsWith('/delivery-channels'))
        return new Response(JSON.stringify(channels));
      if (url.pathname.endsWith('/writers'))
        return new Response(
          JSON.stringify({
            items: [{ id: 'writer-1', name: '試験ライター' }],
            total: 1,
          }),
        );
      if (url.pathname.endsWith('/series'))
        return new Response(JSON.stringify({ id: 'series-1' }), {
          status: 201,
        });
      if (url.pathname.includes('/series/series-1'))
        return new Response(
          JSON.stringify({
            series: {
              id: 'series-1',
              title: '展示会レポート',
              planStatus: 'approved',
            },
            writer: { name: '試験ライター' },
            deliveryChannels: [],
            episodes: [],
            articles: [
              {
                id: 'article-1',
                sequence: 1,
                title: '記事',
                status: 'approved',
              },
            ],
          }),
        );
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'article-1',
              title: '記事',
              seriesTitle: '展示会レポート',
              sequence: 1,
              status: 'approved',
            },
          ],
          total: 1,
        }),
      );
    }),
  );
  return requests;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('article revision and delivery screens', () => {
  beforeAll(async () => {
    installFetch();
    await warmUpScreen(
      '/example-corp/articles/article-1',
      () => screen.queryByText('最新版の本文') !== null,
    );
  });

  it('uses the latest revision by default, keeps revision in tab URLs, filters reviews, and approves the shown revision', async () => {
    const requests = installFetch();
    window.history.pushState({}, '', '/example-corp/articles/article-1');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('最新版の本文')),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '版 2' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: '版のレビュー' }));
    expect(window.location.search).toBe('?tab=reviews&revision=2');
    expect(
      await waitRendered(() => screen.getByText('最新版の指摘')),
    ).toBeVisible();
    expect(screen.queryByText('初版の指摘')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '版 2' }));
    await userEvent.click(screen.getByRole('button', { name: '承認' }));
    const approval = requests.find((request) =>
      request.path.endsWith('/approval'),
    );
    expect(JSON.parse(approval?.body ?? '{}')).toEqual({ revisionNumber: 2 });
  });

  it('shows the selected revision badge and opens the latest revision by default', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/articles/article-1');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('最新版の本文')),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '版 2' })).toBeVisible();
    expect(screen.getAllByText('版 2')).toHaveLength(2);

    cleanup();
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?revision=1',
    );
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('初版の本文')),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '版 1' })).toBeVisible();
    expect(screen.getAllByText('版 1')).toHaveLength(2);
  });

  it('renders an article with no revisions without throwing', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/articles/article-empty');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('版がありません')),
    ).toBeVisible();
  });

  it('opens article links without pinning revision one', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/articles');
    render(<App />);
    await waitRendered(() => screen.getByText('記事一覧'));
    const articleLink = (
      await waitRendered(() => screen.getAllByRole('link', { name: '記事' }))
    ).find((link) => link.getAttribute('href')?.includes('/article-1'));
    expect(articleLink).toBeDefined();
    expect(articleLink!).toHaveAttribute(
      'href',
      '/example-corp/articles/article-1?tab=revision',
    );

    cleanup();
    window.history.pushState(
      {},
      '',
      '/example-corp/series/series-1?tab=articles',
    );
    render(<App />);
    await waitRendered(() => screen.getByText('第1回'));
    const seriesArticleLink = (
      await waitRendered(() => screen.getAllByRole('link', { name: '記事' }))
    ).find((link) => link.getAttribute('href')?.includes('/article-1'));
    expect(seriesArticleLink).toBeDefined();
    expect(seriesArticleLink!).toHaveAttribute(
      'href',
      '/example-corp/articles/article-1?tab=revision',
    );
  });

  it('includes the tenant slug in the schedule link', async () => {
    installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=deliveries',
    );
    render(<App />);
    expect(
      await waitRendered(() =>
        screen.getByRole('link', { name: '配信を予約' }),
      ),
    ).toHaveAttribute(
      'href',
      '/example-corp/articles/article-1/deliveries/new',
    );
  });

  it('posts every checked channel when creating a series', async () => {
    const requests = installFetch();
    window.history.pushState({}, '', '/example-corp/series/new');
    render(<App />);
    const checkboxes = await waitRendered(() =>
      screen.getAllByRole('checkbox'),
    );
    expect(checkboxes).toHaveLength(2);
    await waitRendered(() => expect(checkboxes[0]).toBeChecked());
    await userEvent.click(checkboxes[0]);
    expect(checkboxes[0]).not.toBeChecked();
    await userEvent.click(checkboxes[1]);
    expect(checkboxes[0]).not.toBeChecked();
    expect(checkboxes[1]).toBeChecked();
    await userEvent.type(
      screen.getByRole('textbox', { name: '題名' }),
      '新しい連載',
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: '目的' }),
      '展示会の価値',
    );
    await userEvent.click(screen.getByRole('button', { name: '連載を作成' }));
    const seriesRequest = requests.find(
      (request) =>
        request.path.endsWith('/series') && request.method === 'POST',
    );
    expect(JSON.parse(seriesRequest?.body ?? '{}').deliveryChannelIds).toEqual([
      'channel-2',
    ]);
  });

  it('submits the channel shown as selected when scheduling delivery', async () => {
    const requests = installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1/deliveries/new',
    );
    render(<App />);
    const channelSelect = await waitRendered(() =>
      screen.getByRole('combobox'),
    );
    await waitRendered(() => expect(channelSelect).toHaveValue('channel-1'));
    await userEvent.type(
      screen.getByLabelText('日時（日本時間）'),
      '2026-12-25T10:00',
    );
    await userEvent.click(screen.getByRole('button', { name: '予約する' }));
    const deliveryRequest = requests.find(
      (request) =>
        request.path.endsWith('/deliveries') && request.method === 'POST',
    );
    expect(JSON.parse(deliveryRequest?.body ?? '{}').deliveryChannelId).toBe(
      'channel-1',
    );
    expect(JSON.parse(deliveryRequest?.body ?? '{}').scheduledAt).toBe(
      '2026-12-25T01:00:00.000Z',
    );
  });
});
