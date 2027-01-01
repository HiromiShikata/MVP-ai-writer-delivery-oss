import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';

const session = (webOperationMenusEnabled: boolean) => ({
  user: {
    id: 'user-1',
    name: '架空制作担当者',
    email: 'owner@example-corp.example',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: '架空制作株式会社',
        roleNames: ['Owner'],
        permissions: ['seriesArticleView'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
  featureFlags: { webOperationMenusEnabled },
});

const articleDetail = {
  article: {
    id: 'article-1',
    title: '展示会の記録',
    status: 'reviewing',
    seriesTitle: '架空の連載',
  },
  revisions: [
    {
      id: 'revision-1',
      articleId: 'article-1',
      number: 1,
      title: '展示会の記録',
      body: '展示会を取材しました。\n会場の様子を伝えます。',
      lineEvidences: [],
      createdByUserId: null,
      approvedBy: null,
      approvedAt: null,
    },
  ],
  reviews: [],
  deliveries: [],
  deliveryChannels: [
    {
      id: 'channel-1',
      tenantId: 'tenant-1',
      name: '架空の配信先',
      readerDescription: '架空の読者説明',
    },
  ],
  reviewers: [],
  writer: {
    id: 'writer-1',
    name: '架空制作ライター',
    persona: '展示会の学びを伝える',
  },
  styleGuide: {
    version: 2,
    status: 'confirmed',
    items: [
      {
        aspect: '語調',
        policy: '敬体で書く',
        quote: '展示会を取材しました。',
      },
    ],
  },
};

function installFetch(
  webOperationMenusEnabled: boolean,
  detail: unknown = articleDetail,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://article.example.test')
        .pathname;
      if (path === '/api/session')
        return new Response(JSON.stringify(session(webOperationMenusEnabled)), {
          status: 200,
        });
      if (path === '/api/tenants/example-corp/articles/article-1')
        return new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('article detail writer and reader view', () => {
  it('shows the writer, the style guide items and the reader description on their own tab and returns to the body', async () => {
    installFetch(true);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    render(<App />);
    const user = userEvent.setup();

    await waitRendered(() => screen.getByText('会場の様子を伝えます。'));
    await user.click(screen.getByRole('button', { name: 'ライターと読者' }));

    const writerLink = screen.getByRole('link', { name: '架空制作ライター' });
    expect(writerLink).toHaveAttribute(
      'href',
      '/example-corp/writers/writer-1',
    );
    expect(screen.getByText('展示会の学びを伝える')).toBeInTheDocument();
    expect(screen.getByText('版 2')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '語調' })).toBeInTheDocument();
    expect(
      screen.getByRole('cell', { name: '敬体で書く' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('cell', { name: '展示会を取材しました。' }),
    ).toBeInTheDocument();
    expect(screen.getByText('架空の読者説明')).toBeInTheDocument();
    expect(
      screen.queryByText('会場の様子を伝えます。'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '版 1' }));
    expect(
      await waitRendered(() => screen.getByText('会場の様子を伝えます。')),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '架空制作ライター' })).toBeNull();
  });

  it('keeps the article tabs without the writer tab while the feature flag is disabled', async () => {
    installFetch(false);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    render(<App />);

    await waitRendered(() => screen.getByText('会場の様子を伝えます。'));
    expect(
      screen.queryByRole('button', { name: 'ライターと読者' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '版 1' })).toBeInTheDocument();
  });
});

describe('article detail saved revision settings', () => {
  const savedDetail = {
    ...articleDetail,
    revisions: [
      ...articleDetail.revisions,
      {
        id: 'revision-2',
        articleId: 'article-1',
        number: 2,
        title: '展示会の記録',
        body: '後から直した本文です。',
        lineEvidences: [],
        createdByUserId: null,
        approvedBy: null,
        approvedAt: null,
      },
    ],
    revisionSettings: [
      {
        revisionId: 'revision-1',
        writer: {
          id: 'writer-0',
          name: '保存 ライター',
          persona: '保存された人物像',
        },
        styleGuide: {
          version: 1,
          status: 'draft' as const,
          items: [
            { aspect: '保存 項目', policy: '保存 方針', quote: '保存 引用' },
          ],
        },
        channels: [{ name: '保存 配信先', readerDescription: '保存 読者' }],
      },
    ],
  };

  function installSavedFetch() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), 'https://article.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session(true)), { status: 200 });
        if (path === '/api/tenants/example-corp/articles/article-1')
          return new Response(JSON.stringify(savedDetail), { status: 200 });
        return new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
        });
      }),
    );
  }

  it('shows the settings saved with the selected revision and marks a revision without saved settings as the current settings', async () => {
    installSavedFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=writer&revision=1',
    );
    render(<App />);
    await waitRendered(() =>
      screen.getByRole('link', { name: '保存 ライター' }),
    );
    expect(screen.getByText('保存された人物像')).toBeInTheDocument();
    expect(screen.getByText('保存 読者')).toBeInTheDocument();
    expect(screen.queryByText(/今の設定/)).toBeNull();
    cleanup();

    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=writer&revision=2',
    );
    installSavedFetch();
    render(<App />);
    await waitRendered(() =>
      screen.getByRole('link', { name: '架空制作ライター' }),
    );
    expect(screen.getByText(/今の設定/)).toBeInTheDocument();
    expect(screen.getByText('架空の読者説明')).toBeInTheDocument();
  });
});

const recordedComposition = {
  subjectCandidates: [
    { rank: 1, subject: '架空の件名', impression: '架空の印象' },
  ],
  selectedSubject: '架空の件名',
  selectionReason: '7人の読者のうち6人が選び、合計21点',
  readerFeedback: {
    stoppedAt: null,
    likedLines: [],
    unneededLines: [],
    takeaway: '架空の学び',
    interestScore: 6,
    learningScore: 7,
  },
};
const humanEditedDetail = {
  ...articleDetail,
  revisions: [
    { ...articleDetail.revisions[0], composition: recordedComposition },
    {
      ...articleDetail.revisions[0],
      id: 'revision-2',
      number: 2,
      title: '人が直した題名',
      body: '人が直した本文です。',
      composition: null,
    },
  ],
};

describe('article detail composition record', () => {
  it('shows the latest product-written record for a human-edited revision and names its revision', async () => {
    installFetch(true, humanEditedDetail);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=writer&revision=2',
    );
    render(<App />);
    await waitRendered(() => screen.getByText('件名の選び方'));
    expect(screen.getAllByText('版 1 を書いたときの記録')).toHaveLength(2);
    expect(
      screen.getByText('架空の件名', { exact: false }),
    ).toBeInTheDocument();
  });

  it('shows no record when no revision was written by the product', async () => {
    installFetch(true, articleDetail);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=writer&revision=1',
    );
    render(<App />);
    await waitRendered(() => screen.getByText('ライタースタイルガイド'));
    expect(screen.queryByText('件名の選び方')).toBeNull();
    expect(screen.queryByText('読者役の感想')).toBeNull();
  });
});

describe('article detail channel frame', () => {
  it('keeps the delivery channel frame at its text height beside a title that wraps', async () => {
    const longTitleDetail = {
      ...articleDetail,
      revisions: [
        {
          ...articleDetail.revisions[0],
          title: '1通の書き直しを頼んだら、13通消えました。'.repeat(3),
        },
      ],
    };
    installFetch(true, longTitleDetail);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    render(<App />);
    await waitRendered(() => screen.getByText('架空の配信先'));
    expect(screen.getByText('架空の配信先')).toHaveStyle({
      alignSelf: 'flex-start',
      flexShrink: '0',
    });
  });
});

const bodyWithBlankLine = {
  ...articleDetail,
  revisions: [
    {
      ...articleDetail.revisions[0],
      body: '一行目\n\n二行目',
      lineEvidences: [
        {
          lineNumber: 1,
          sourceType: 'sourceMaterial',
          sourceId: 'm-1',
          quote: '一',
        },
        {
          lineNumber: 3,
          sourceType: 'sourceMaterial',
          sourceId: 'm-1',
          quote: '二',
        },
      ],
    },
  ],
};

describe('article detail body lines', () => {
  it('numbers only text lines and keeps each evidence on its own body line', async () => {
    installFetch(true, bodyWithBlankLine);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    const { container } = render(<App />);
    await waitRendered(() => screen.getByText('二行目'));
    const rows = Array.from(
      container.querySelectorAll('.article-revision-line'),
    ).map((row) => row.textContent);
    expect(rows).toEqual(['1一行目一', '2二行目二']);
    expect(screen.queryByText('なし（語り）')).toBeNull();
  });

  it('keeps the previous numbered layout when the web operation menus are off', async () => {
    installFetch(false, bodyWithBlankLine);
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    const { container } = render(<App />);
    await waitRendered(() => screen.getByText('二行目'));
    const rows = Array.from(
      container.querySelectorAll('.article-revision-line'),
    ).map((row) => row.textContent);
    expect(rows).toHaveLength(
      bodyWithBlankLine.revisions[0].body.split('\n').length,
    );
    expect(rows[0]).toMatch(/^1一行目/);
    expect(rows[1]).toMatch(/^2.*なし（語り）$/);
  });

  it('shows only the body when no line has an evidence quote', async () => {
    installFetch(true, {
      ...bodyWithBlankLine,
      revisions: [{ ...bodyWithBlankLine.revisions[0], lineEvidences: [] }],
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/articles/article-1?tab=revision&revision=1',
    );
    const { container } = render(<App />);
    await waitRendered(() => screen.getByText('二行目'));
    expect(container.querySelectorAll('.article-revision-line')).toHaveLength(
      0,
    );
    expect(screen.getByText('一行目')).toBeInTheDocument();
    expect(screen.queryByText('なし（語り）')).toBeNull();
  });
});
