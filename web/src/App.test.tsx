import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { waitRendered } from './testing/waitRendered';
import { warmUpScreen } from './testing/warmUpScreen';

const session = (permissions: string[], slug = 'example-corp') => ({
  user: {
    id: 'user-1',
    name: '試験 太郎',
    email: 'writer@example.test',
    isSuperAdmin: false,
    tenants: [
      {
        slug,
        name: '架空制作株式会社',
        roleNames: ['編集者'],
        permissions,
        deliveryChannelIds: ['channel-1'],
        isOwner: false,
      },
    ],
  },
});
const responses: Record<string, unknown> = {
  '/api/session': session([
    'seriesArticleView',
    'writerManagement',
    'sourceMaterialManagement',
  ]),
  '/api/tenants/example-corp/series': {
    items: [
      { id: 'series-1', title: 'Example Event 2026', planStatus: 'approved' },
    ],
    total: 1,
  },
  '/api/tenants/example-corp/writers': {
    items: [
      { id: 'writer-1', name: '試験 ライター', persona: '展示会を取材する' },
    ],
    total: 1,
  },
  '/api/tenants/example-corp/source-materials': {
    items: [
      { id: 'material-1', title: 'Example Event 2026', kind: 'exhibition' },
    ],
    total: 1,
  },
};

const installFetch = () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(input.toString(), 'https://writer.example.test')
      .pathname;
    const response =
      path === '/api/session'
        ? session(['seriesArticleView'], 'other-tenant')
        : {
            items: [
              {
                id: 'article-1',
                title: '記事',
                seriesTitle: '連載',
                sequence: 1,
                status: 'writing',
              },
            ],
            total: 1,
          };
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Japanese application screens', () => {
  beforeAll(async () => {
    installFetch();
    await warmUpScreen(
      '/other-tenant/articles',
      () => screen.queryByText('記事一覧') !== null,
    );
  });

  it('routes a non-default tenant article list request to that tenant', async () => {
    const fetchMock = installFetch();
    window.history.pushState({}, '', '/other-tenant/articles');

    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('記事一覧')),
    ).toBeInTheDocument();
    const requestPaths = fetchMock.mock.calls.map(
      ([input]) =>
        new URL(String(input), 'https://writer.example.test').pathname,
    );
    expect(requestPaths).toContain('/api/tenants/other-tenant/articles');
    expect(requestPaths).not.toContain('/api/tenants/example-corp/articles');
  });

  it('renders the product heading and representative series, writer, and material data from URL keyed fetches', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (input: RequestInfo | URL) =>
          new Response(
            JSON.stringify(
              responses[
                new URL(input.toString(), 'https://writer.example.test')
                  .pathname
              ] ?? { items: [], total: 0 },
            ),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('記事配信')),
    ).toBeInTheDocument();
    expect(
      await waitRendered(() => screen.getByText('架空制作株式会社')),
    ).toBeInTheDocument();
    expect(
      await waitRendered(() => screen.getByText('Example Event 2026')),
    ).toBeInTheDocument();
  });

  it('shows exactly the sidebar entities granted by the session permissions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(input.toString(), 'https://writer.example.test')
          .pathname;
        return new Response(
          JSON.stringify(
            path === '/api/session'
              ? session([
                  'userManagement',
                  'roleManagement',
                  'deliveryChannelManagement',
                  'writerManagement',
                  'reviewerManagement',
                  'sourceMaterialManagement',
                  'seriesArticleView',
                  'seriesArticleEdit',
                  'articleApproval',
                  'deliveryScheduling',
                ])
              : { items: [], total: 0 },
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);
    const permittedEntities = [
      '連載',
      '記事',
      'ライター',
      'レビュアー',
      '素材',
      '配信',
      'ユーザー',
      'ロール',
      'デリバリーチャネル',
    ];
    const sidebar = (
      await waitRendered(() => screen.getAllByRole('complementary'))
    ).at(-1);
    if (!sidebar) throw new Error('sidebar missing');
    for (const entity of permittedEntities)
      expect(sidebar).toHaveTextContent(entity);
    expect(
      await waitRendered(() =>
        screen.getAllByRole('link', {
          name: /連載|記事|ライター|レビュアー|素材|配信|ユーザー|ロール|デリバリーチャネル/,
        }),
      ),
    ).toHaveLength(permittedEntities.length);
  });
});
