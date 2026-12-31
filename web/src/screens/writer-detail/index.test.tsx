import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';

const session = {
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
        permissions: ['writerManagement'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
  featureFlags: { webOperationMenusEnabled: true },
};

const detail = {
  writer: {
    id: 'writer-1',
    tenant_id: 'tenant-1',
    name: '架空制作ライター',
    persona: '展示会の学びを伝える',
  },
  styleReferenceArticles: [
    {
      id: 'article-1',
      writer_id: 'writer-1',
      author: '架空制作編集部',
      title: '展示会の記録',
      source: '架空制作株式会社の展示会メモ',
      body: '展示会で得た学びを伝える。',
    },
  ],
  styleGuides: [],
  styleGuideJob: null,
};

function installFetch(
  overrides: Record<string, unknown> = {},
  currentSession = session,
) {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      calls.push({ path, init });
      if (init?.method === 'PUT' && overrides[path])
        return new Response(JSON.stringify(overrides[path]), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      if (init?.method === 'PUT' && overrides[`PUT ${path}`])
        return new Response(JSON.stringify(overrides[`PUT ${path}`]), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      if (path === '/api/session')
        return new Response(JSON.stringify(currentSession), { status: 200 });
      if (path === '/api/tenants/example-corp/writers/writer-1')
        return new Response(JSON.stringify(overrides[path] ?? detail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (path.endsWith('/style-reference-articles'))
        return new Response(JSON.stringify({ id: 'article-2' }), {
          status: 201,
        });
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('writer detail screen', () => {
  it('keeps displaying the existing writer fields and reference article list', async () => {
    installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('架空制作ライター')),
    ).toBeInTheDocument();
    expect(screen.getByText('展示会の記録')).toBeInTheDocument();
    expect(screen.getByText('架空制作編集部')).toBeInTheDocument();
    expect(screen.getByText('展示会の学びを伝える')).toBeInTheDocument();
  });

  it('keeps the existing reference article layout while the operations menu is closed', async () => {
    installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('展示会の記録')),
    ).toBeInTheDocument();
    expect(screen.getByText('架空制作編集部')).toBeInTheDocument();
    expect(screen.getByText('展示会の学びを伝える')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '記事を登録' }),
    ).not.toBeInTheDocument();
  });

  it('opens the menu, shows the article dialog, and registers a style reference article', async () => {
    const calls = installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    const user = userEvent.setup();

    expect(
      await waitRendered(() => screen.getByText('展示会の記録')),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: '記事を登録' }));
    expect(
      screen.getByRole('heading', { name: '記事を登録' }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: '著者' }),
      '架空制作編集部',
    );
    await user.type(
      screen.getByRole('textbox', { name: '題名' }),
      '展示会の学び',
    );
    await user.type(
      screen.getByRole('textbox', { name: '出典' }),
      '架空制作株式会社の展示会メモ',
    );
    await user.type(
      screen.getByRole('textbox', { name: '本文' }),
      '展示会で得た学びを伝える。',
    );
    await user.click(screen.getByRole('button', { name: '登録' }));

    await waitRendered(() => {
      expect(
        calls.some(
          (call) =>
            call.path ===
              '/api/tenants/example-corp/writers/writer-1/style-reference-articles' &&
            call.init?.method === 'POST' &&
            call.init.body ===
              JSON.stringify({
                author: '架空制作編集部',
                title: '展示会の学び',
                source: '架空制作株式会社の展示会メモ',
                body: '展示会で得た学びを伝える。',
              }),
        ),
      ).toBe(true);
    });
  });

  it('constrains the article operation menu to the viewport', async () => {
    installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    const user = userEvent.setup();

    await waitRendered(() => screen.getByText('展示会の記録'));
    await user.click(screen.getByRole('button', { name: '⋯' }));

    const menu = screen
      .getByRole('button', { name: '記事を登録' })
      .closest('.dropdown-content');
    expect(menu).not.toBeNull();
    expect((menu as HTMLElement).style.maxWidth).toBe('calc(-16px + 100vw)');
  });

  it('keeps both reference article dialog actions on one line', async () => {
    installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    const user = userEvent.setup();

    await waitRendered(() => screen.getByText('展示会の記録'));
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: '記事を登録' }));

    expect(screen.getByRole('button', { name: '登録' })).toHaveStyle({
      whiteSpace: 'nowrap',
    });
    expect(screen.getByRole('button', { name: '閉じる' })).toHaveStyle({
      whiteSpace: 'nowrap',
    });
  });

  it('keeps the mobile account header and writer tabs overflow-safe', async () => {
    const mobileName = 'とても長い利用者名でスマートフォン幅を超える担当者';
    installFetch(
      {},
      { ...session, user: { ...session.user, name: mobileName } },
    );
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);

    await waitRendered(() => screen.getByText('展示会の記録'));
    const header = document.querySelector('.app-header');
    const tabs = document.querySelector('.url-tabs');
    expect(header).not.toBeNull();
    expect((header as HTMLElement).style.minWidth).toBe('0px');
    expect(screen.getByText(mobileName)).toHaveAttribute('title', mobileName);
    expect(tabs).not.toBeNull();
    expect((tabs as HTMLElement).style.overflowX).toBe('auto');
  });

  it('hides article and style guide operations when the feature flag is disabled', async () => {
    const disabledSession = {
      ...session,
      featureFlags: { webOperationMenusEnabled: false },
    };
    installFetch({}, disabledSession);
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('展示会の記録')),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '⋯' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '記事を登録' }),
    ).not.toBeInTheDocument();
    const flagOffTabs = document.querySelector('.url-tabs');
    expect(flagOffTabs).not.toBeNull();
    expect(flagOffTabs).not.toHaveClass('url-tabs-wrap');
    cleanup();
    installFetch(
      {
        '/api/tenants/example-corp/writers/writer-1': {
          ...detail,
          styleReferenceArticles: [],
          styleGuides: [
            {
              id: 'guide-2',
              writer_id: 'writer-1',
              version: 2,
              items: JSON.stringify([
                { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
              ]),
              status: 'draft',
            },
          ],
        },
      },
      disabledSession,
    );
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('語調')),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'ライタースタイルガイドを生成' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '版 2 を確定' }),
    ).not.toBeInTheDocument();
  });

  it('shows guide versions, generates a guide, and confirms a draft version', async () => {
    const guideDetail = {
      ...detail,
      styleReferenceArticles: [],
      styleGuides: [
        {
          id: 'guide-2',
          writer_id: 'writer-1',
          version: 2,
          items: JSON.stringify([
            { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
          ]),
          status: 'draft',
        },
        {
          id: 'guide-1',
          writer_id: 'writer-1',
          version: 1,
          items: '[]',
          status: 'draft',
        },
      ],
    };
    const calls = installFetch({
      '/api/tenants/example-corp/writers/writer-1': guideDetail,
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    const user = userEvent.setup();
    expect(
      await waitRendered(() => screen.getByText('版 2')),
    ).toBeInTheDocument();
    expect(screen.getByText('版 1')).toBeInTheDocument();
    expect(screen.getByText('作成中')).toBeInTheDocument();
    expect(screen.getByText('項目')).toBeInTheDocument();
    expect(screen.getByText('方針')).toBeInTheDocument();
    expect(screen.getByText('本文の引用')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '確定' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ライタースタイルガイドを生成' }));
    expect(calls.some((call) => call.path.endsWith('/style-guides'))).toBe(
      true,
    );
  });

  it('opens the guide menu, asks for confirmation, and confirms the draft version', async () => {
    const guideDetail = {
      ...detail,
      styleReferenceArticles: [],
      styleGuides: [
        {
          id: 'guide-2',
          writer_id: 'writer-1',
          version: 2,
          items: JSON.stringify([
            { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
          ]),
          status: 'draft' as const,
        },
      ],
    };
    const calls = installFetch({
      '/api/tenants/example-corp/writers/writer-1': guideDetail,
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    const user = userEvent.setup();

    expect(
      await waitRendered(() => screen.getByText('版 2')),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: '版 2 を確定' }));
    expect(
      screen.getByRole('heading', { name: '版 2 を確定' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ライタースタイルガイドを確定しますか？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '確認' }));

    await waitRendered(() => {
      expect(
        calls.some(
          (call) =>
            call.path ===
              '/api/tenants/example-corp/writers/writer-1/style-guides/2/status' &&
            call.init?.method === 'PUT' &&
            call.init.body === JSON.stringify({ status: 'confirmed' }),
        ),
      ).toBe(true);
    });
  });

  it('shows the guide confirmation failure inside the confirmation dialog', async () => {
    const guideDetail = {
      ...detail,
      styleReferenceArticles: [],
      styleGuides: [
        {
          id: 'guide-2',
          writer_id: 'writer-1',
          version: 2,
          items: JSON.stringify([
            { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
          ]),
          status: 'draft' as const,
        },
      ],
    };
    installFetch({
      '/api/tenants/example-corp/writers/writer-1': guideDetail,
      '/api/tenants/example-corp/writers/writer-1/style-guides/2/status': {
        error: { message: 'ライタースタイルガイドを確定できません' },
      },
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    const user = userEvent.setup();

    expect(
      await waitRendered(() => screen.getByText('版 2')),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: '版 2 を確定' }));
    await user.click(screen.getByRole('button', { name: '確認' }));

    const dialog = (
      await waitRendered(() =>
        screen.getByRole('heading', { name: '版 2 を確定' }),
      )
    ).closest('.dialog') as HTMLElement;
    await waitRendered(() => {
      expect(dialog).toHaveTextContent('ライタースタイルガイドを確定できません');
    });
  });

  it('refetches an empty newest guide every five seconds without showing loading and stops after it is filled', async () => {
    vi.useFakeTimers();
    let writerRequests = 0;
    const filledGuide = {
      ...detail,
      styleReferenceArticles: [],
      styleGuides: [
        {
          id: 'guide-2',
          writer_id: 'writer-1',
          version: 2,
          items: JSON.stringify([
            { aspect: '語調', policy: '簡潔に書く', quote: '展示会で学ぶ' },
          ]),
          status: 'draft',
        },
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session));
        if (path === '/api/tenants/example-corp/writers/writer-1') {
          writerRequests += 1;
          const response =
            writerRequests === 1
              ? {
                  ...detail,
                  styleReferenceArticles: [],
                  styleGuides: [
                    {
                      id: 'guide-2',
                      writer_id: 'writer-1',
                      version: 2,
                      items: '[]',
                      status: 'draft',
                      styleGuideJob: { status: 'pending' },
                    },
                  ],
                }
              : filledGuide;
          return new Response(JSON.stringify(response));
        }
        return new Response(JSON.stringify({ items: [], total: 0 }));
      }),
    );
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText('作成中')).toBeInTheDocument();
    expect(screen.queryByText('読み込み中')).not.toBeInTheDocument();
    expect(writerRequests).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText('展示会で学ぶ')).toBeInTheDocument();
    expect(screen.queryByText('読み込み中')).not.toBeInTheDocument();
    expect(writerRequests).toBe(2);

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });
    expect(writerRequests).toBe(2);
  });

  it('does not show a confirmation button for an empty draft guide', async () => {
    installFetch({
      '/api/tenants/example-corp/writers/writer-1': {
        ...detail,
        styleReferenceArticles: [],
        styleGuides: [
          {
            id: 'guide-1',
            writer_id: 'writer-1',
            version: 1,
            items: '[]',
            status: 'draft',
          },
        ],
      },
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-guide',
    );
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('作成中')),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '確定' }),
    ).not.toBeInTheDocument();
  });

  it.each(['pending', 'running'] as const)(
    'shows 作成中 while the empty guide job is %s',
    async (status) => {
      installFetch({
        '/api/tenants/example-corp/writers/writer-1': {
          ...detail,
          styleReferenceArticles: [],
          styleGuides: [
            {
              id: 'guide-1',
              writer_id: 'writer-1',
              version: 1,
              items: '[]',
              status: 'draft',
              styleGuideJob: { status },
            },
          ],
        },
      });
      window.history.pushState(
        {},
        '',
        '/example-corp/writers/writer-1?tab=style-guide',
      );
      render(<App />);
      expect(
        await waitRendered(() => screen.getByText('作成中')),
      ).toBeInTheDocument();
    },
  );

  it.each(['failed', 'done'] as const)(
    'shows a failure and stops polling after an empty guide job is %s',
    async (status) => {
      vi.useFakeTimers();
      let writerRequests = 0;
      installFetch({
        '/api/tenants/example-corp/writers/writer-1': {
          ...detail,
          styleReferenceArticles: [],
          styleGuides: [
            {
              id: 'guide-1',
              writer_id: 'writer-1',
              version: 1,
              items: '[]',
              status: 'draft',
              styleGuideJob: { status },
            },
          ],
        },
      });
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockImplementation(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session')
          return new Response(JSON.stringify(session));
        if (path === '/api/tenants/example-corp/writers/writer-1') {
          writerRequests += 1;
          return new Response(
            JSON.stringify({
              ...detail,
              styleReferenceArticles: [],
              styleGuides: [
                {
                  id: 'guide-1',
                  writer_id: 'writer-1',
                  version: 1,
                  items: '[]',
                  status: 'draft',
                  styleGuideJob: { status },
                },
              ],
            }),
          );
        }
        return new Response(JSON.stringify({ items: [], total: 0 }));
      });
      window.history.pushState(
        {},
        '',
        '/example-corp/writers/writer-1?tab=style-guide',
      );
      render(<App />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText('作成に失敗しました')).toBeInTheDocument();
      expect(writerRequests).toBe(1);
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(writerRequests).toBe(1);
    },
  );
});

describe('writer profile edit dialog', () => {
  it('saves the edited writer name and persona from the operations menu', async () => {
    const calls = installFetch();
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    const user = userEvent.setup();

    await waitRendered(() => screen.getByText('架空制作ライター'));
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'ライターを直す' }));
    expect(
      screen.getByRole('heading', { name: 'ライターを直す' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '名前' })).toHaveValue(
      '架空制作ライター',
    );
    expect(screen.getByRole('textbox', { name: '人物像' })).toHaveValue(
      '展示会の学びを伝える',
    );

    await user.clear(screen.getByRole('textbox', { name: '名前' }));
    await user.type(
      screen.getByRole('textbox', { name: '名前' }),
      '架空制作更新ライター',
    );
    await user.clear(screen.getByRole('textbox', { name: '人物像' }));
    await user.type(
      screen.getByRole('textbox', { name: '人物像' }),
      '展示会の記録を丁寧に伝える',
    );
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitRendered(() =>
      expect(
        screen.queryByRole('heading', { name: 'ライターを直す' }),
      ).not.toBeInTheDocument(),
    );
    const put = calls.find((call) => call.init?.method === 'PUT');
    expect(put?.path).toBe('/api/tenants/example-corp/writers/writer-1');
    expect(JSON.parse(String(put?.init?.body))).toEqual({
      name: '架空制作更新ライター',
      persona: '展示会の記録を丁寧に伝える',
    });
  });

  it.each([
    ['name', '名前'],
    ['persona', '人物像'],
  ] as const)(
    'keeps the save action disabled while the %s is blank',
    async (_field, label) => {
      const calls = installFetch();
      window.history.pushState(
        {},
        '',
        '/example-corp/writers/writer-1?tab=style-reference-articles',
      );
      render(<App />);
      const user = userEvent.setup();

      await waitRendered(() => screen.getByText('架空制作ライター'));
      await user.click(screen.getByRole('button', { name: '⋯' }));
      await user.click(screen.getByRole('button', { name: 'ライターを直す' }));
      await user.clear(screen.getByRole('textbox', { name: label }));

      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
      expect(calls.some((call) => call.init?.method === 'PUT')).toBe(false);
    },
  );

  it('shows the refusal message from the server inside the edit dialog', async () => {
    installFetch({
      'PUT /api/tenants/example-corp/writers/writer-1': {
        error: { message: 'ライターの名前を入力してください' },
      },
    });
    window.history.pushState(
      {},
      '',
      '/example-corp/writers/writer-1?tab=style-reference-articles',
    );
    render(<App />);
    const user = userEvent.setup();

    await waitRendered(() => screen.getByText('架空制作ライター'));
    await user.click(screen.getByRole('button', { name: '⋯' }));
    await user.click(screen.getByRole('button', { name: 'ライターを直す' }));
    await user.click(screen.getByRole('button', { name: '保存' }));

    expect(
      await waitRendered(() =>
        screen.getByText('ライターの名前を入力してください'),
      ),
    ).toBeInTheDocument();
  });
});
