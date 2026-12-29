import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { waitRendered } from './testing/waitRendered';

const tenant = {
  id: 'tenant-1',
  name: '架空制作株式会社',
  slug: 'example-corp',
  status: 'active',
};
const permissions = [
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
] as const;
const session = {
  user: {
    id: 'user-1',
    name: '架空制作担当者',
    email: 'owner@example-corp.example',
    isSuperAdmin: true,
    tenants: [
      {
        slug: tenant.slug,
        name: tenant.name,
        roleNames: ['Owner'],
        permissions: [...permissions],
        deliveryChannelIds: ['channel-1'],
        isOwner: true,
      },
    ],
  },
};
const series = {
  id: 'series-1',
  tenantId: tenant.id,
  writerId: 'writer-1',
  title: '展示会レポート',
  purpose: '展示会の学びを伝える',
  articleCount: 1,
  planStatus: 'approved',
  planApprovedBy: 'user-1',
  planApprovedAt: '2026-12-24T00:00:00.000Z',
};
const article = {
  id: 'article-1',
  seriesId: series.id,
  writerId: 'writer-1',
  sequence: 1,
  aim: '展示会の学びを紹介する',
  status: 'approved',
};
const channel = {
  id: 'channel-1',
  tenantId: tenant.id,
  name: '展示会案内メール',
  readerDescription: '展示会に関心のある読者',
};
const role = {
  id: 'role-1',
  tenantId: tenant.id,
  name: 'Owner',
  permissions: [...permissions],
  fixed: true,
};
const user = {
  id: 'user-1',
  email: 'owner@example-corp.example',
  name: '架空制作担当者',
  status: 'active',
  roleIds: [role.id],
  deliveryChannelIds: [channel.id],
};
const revision = {
  articleId: article.id,
  number: 1,
  title: '展示会で得た学び',
  body: '展示会で得た学びを紹介します。',
  lineEvidences: [],
  createdByUserId: user.id,
  approvedBy: user.id,
  approvedAt: '2026-12-24T00:00:00.000Z',
};
const delivery = {
  id: 'delivery-1',
  articleId: article.id,
  deliveryChannelId: channel.id,
  scheduledAt: '2026-12-24T01:00:00.000Z',
  status: 'scheduled',
  sentArticleRevisionId: null,
  sentCount: 0,
  openCount: 0,
  clickCount: 0,
  applicationCount: 0,
};
const writer = {
  id: 'writer-1',
  tenantId: tenant.id,
  name: '展示会ライター',
  persona: '展示会の学びを伝える',
};
const reviewer = {
  id: 'reviewer-1',
  tenantId: tenant.id,
  name: '品質レビュアー',
  viewpoint: '読者',
  instruction: '根拠を確認する',
};
const sourceMaterial = {
  id: 'material-1',
  tenantId: tenant.id,
  kind: 'exhibition',
  title: '展示会素材2026',
  source: '架空制作株式会社の展示会メモ',
  body: '展示会で得た学びをメールマガジンにする。',
  importedAt: '2026-12-24T00:00:00.000Z',
};

const responseFor = (path: string): unknown => {
  if (path === '/api/session') return session;
  if (path === '/api/invitations/token')
    return {
      email: 'owner@example-corp.example',
      tenantName: tenant.name,
      roleName: 'Owner',
    };
  if (path === '/api/admin/tenants') return { items: [tenant], total: 1 };
  if (path === '/api/admin/tenants/example-corp')
    return { tenant, users: [user] };
  if (path === '/api/admin/llm-usages')
    return {
      items: [
        {
          id: 'usage-1',
          tenantId: tenant.id,
          purpose: 'article',
          model: 'gpt-6.3-astra',
          inputTokens: 10,
          cachedInputTokens: 0,
          outputTokens: 20,
          costUsd: 0.01,
          createdAt: '2026-12-24T00:00:00.000Z',
        },
      ],
      total: 1,
    };
  if (path.endsWith('/series/series-1'))
    return {
      series,
      writer: { name: '架空制作ライター' },
      deliveryChannels: [{ name: channel.name }],
      episodes: [{ sequence: 1, aim: article.aim, status: article.status }],
      articles: [article],
    };
  if (path.endsWith('/articles/article-1'))
    return {
      article: { ...article, seriesTitle: series.title, title: revision.title },
      revisions: [revision],
      reviews: [],
      deliveries: [delivery],
      deliveryChannels: [{ id: channel.id, name: channel.name }],
      reviewers: [],
    };
  if (path.endsWith('/delivery-channels/channel-1'))
    return { deliveryChannel: channel, integration: null };
  if (path.endsWith('/writers/writer-1'))
    return { writer, styleReferenceArticles: [], styleGuides: [] };
  if (path.endsWith('/reviewers/reviewer-1')) return reviewer;
  if (path.endsWith('/source-materials/material-1')) return sourceMaterial;
  if (path.includes('/writers')) return { items: [writer], total: 1 };
  if (path.includes('/reviewers')) return { items: [reviewer], total: 1 };
  if (path.includes('/source-materials'))
    return { items: [sourceMaterial], total: 1 };
  if (path.includes('/deliveries')) return { items: [delivery], total: 1 };
  if (path.endsWith('/roles/role-1')) return role;
  if (path.endsWith('/users/user-1'))
    return { user, roles: [role], deliveryChannels: [channel] };
  if (path.includes('/series')) return { items: [series], total: 1 };
  if (path.includes('/articles'))
    return { items: [{ ...article, seriesTitle: series.title }], total: 1 };
  if (path.includes('/delivery-channels'))
    return { items: [channel], total: 1 };
  if (path.includes('/roles')) return { items: [role], total: 1 };
  if (path.includes('/users')) return { items: [user], total: 1 };
  return { items: [], total: 0 };
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('application route screens', () => {
  const routes = [
    ['/login', 'ログイン'],
    ['/password-reset', 'パスワード再設定'],
    ['/password-reset/confirm?token=reset-token', '新しいパスワード'],
    ['/invitations/token', '招待を受け入れる'],
    ['/account', 'アカウント'],
    ['/example-corp/series', '連載一覧'],
    ['/example-corp/series/new', '連載を作成'],
    ['/example-corp/series/series-1?tab=plan', '展示会レポート'],
    ['/example-corp/articles', '記事一覧'],
    [
      '/example-corp/articles/article-1?tab=revision&revision=1',
      '展示会で得た学び',
    ],
    ['/example-corp/articles/article-1/deliveries/new', '配信の予約'],
    ['/example-corp/writers', 'ライター一覧'],
    ['/example-corp/writers/new', 'ライターの新規作成'],
    [
      '/example-corp/writers/writer-1?tab=style-reference-articles',
      '展示会ライター',
    ],
    ['/example-corp/reviewers', 'レビュアー一覧'],
    ['/example-corp/reviewers/new', 'レビュアーの新規作成'],
    ['/example-corp/reviewers/reviewer-1', '品質レビュアー'],
    ['/example-corp/source-materials', '素材一覧'],
    ['/example-corp/source-materials/new', '素材の新規作成'],
    ['/example-corp/source-materials/material-1', '展示会素材2026'],
    ['/example-corp/deliveries?view=list', '展示会案内メール'],
    ['/example-corp/users', 'ユーザー一覧'],
    ['/example-corp/users/new', 'ユーザーの招待'],
    ['/example-corp/users/user-1?tab=roles', '架空制作担当者'],
    ['/example-corp/roles', 'ロール一覧'],
    ['/example-corp/roles/new', 'ロールの新規作成'],
    ['/example-corp/roles/role-1?tab=permissions', 'Owner'],
    ['/example-corp/delivery-channels', 'デリバリーチャネル一覧'],
    ['/example-corp/delivery-channels/new', 'デリバリーチャネルの新規作成'],
    [
      '/example-corp/delivery-channels/channel-1?tab=delivery-channel-integration',
      '展示会案内メール',
    ],
    ['/admin/tenants', 'テナント一覧'],
    ['/admin/tenants/new', 'テナントの新規作成'],
    ['/admin/tenants/example-corp', '架空制作株式会社'],
    ['/admin/llm-usages', 'LLM 利用量'],
  ] as const;

  it.each(routes)(
    'renders %s with its observable heading',
    async (path, heading) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const requestPath = new URL(
            String(input),
            'https://writer.example.test',
          ).pathname;
          return new Response(JSON.stringify(responseFor(requestPath)), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }),
      );
      window.history.pushState({}, '', path);
      render(<App />);
      expect(
        (
          await waitRendered(() =>
            screen.getAllByText(heading, { exact: false }),
          )
        ).length,
      ).toBeGreaterThan(0);
    },
  );
});
