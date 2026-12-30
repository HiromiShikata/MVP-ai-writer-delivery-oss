import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { waitRendered } from '../../testing/waitRendered';

const sessionWithFlag = (webOperationMenusEnabled: boolean) => ({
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
        permissions: ['deliveryScheduling', 'seriesArticleView'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
  featureFlags: { webOperationMenusEnabled },
});

const deliveryRows = [
  { status: 'scheduled', articleTitle: '予約済みの試験記事' },
  { status: 'sent', articleTitle: '送信済みの試験記事' },
  { status: 'sending', articleTitle: '送信中の試験記事' },
  { status: 'failed', articleTitle: '失敗した試験記事' },
  { status: 'onHold', articleTitle: '保留中の試験記事' },
  { status: 'canceled', articleTitle: '取り消し済みの試験記事' },
] as const;

const deliveryList = {
  items: deliveryRows.map((row, index) => ({
    deliveryId: `delivery-${index}`,
    articleId: `article-${index}`,
    articleTitle: row.articleTitle,
    deliveryChannelId: 'channel-1',
    channelName: '試験配信',
    scheduledAt: '2027-01-10T00:00:00.000Z',
    status: row.status,
  })),
  total: deliveryRows.length,
};

function installFetch(
  options: { cancelResponse?: Response } = {},
  currentSession = sessionWithFlag(true),
) {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'https://delivery.example.test')
        .pathname;
      calls.push({ path, init });
      if (path === '/api/session')
        return new Response(JSON.stringify(currentSession), { status: 200 });
      if (path === '/api/tenants/example-corp/deliveries')
        return new Response(JSON.stringify(deliveryList), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (path.endsWith('/status') && init?.method === 'PUT')
        return options.cancelResponse ?? new Response(null, { status: 200 });
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

function rowFor(articleTitle: string): HTMLElement {
  const row = screen.getByText(articleTitle).closest('tr');
  if (!row) throw new Error(`row not found: ${articleTitle}`);
  return row;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('delivery list cancel action', () => {
  it('shows the 取り消し action in the menu of scheduled and held rows when the flag is on', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/deliveries');
    render(<App />);
    const user = userEvent.setup();
    expect(
      await waitRendered(() => screen.getByText('予約済みの試験記事')),
    ).toBeInTheDocument();

    const results = [];
    for (const row of deliveryRows) {
      const tableRow = rowFor(row.articleTitle);
      const menuTrigger = within(tableRow).queryByRole('button', {
        name: '⋯',
      });
      if (menuTrigger) await user.click(menuTrigger);
      results.push({
        status: row.status,
        cancelActionShown:
          within(tableRow).queryByRole('button', { name: '取り消し' }) !== null,
      });
    }

    expect(results).toEqual(
      deliveryRows.map((row) => ({
        status: row.status,
        cancelActionShown:
          row.status === 'scheduled' || row.status === 'onHold',
      })),
    );
  });

  it('sends the cancel request only after the 取り消す button in the confirm dialog is pressed', async () => {
    const calls = installFetch();
    window.history.pushState({}, '', '/example-corp/deliveries');
    render(<App />);
    const user = userEvent.setup();
    expect(
      await waitRendered(() => screen.getByText('予約済みの試験記事')),
    ).toBeInTheDocument();

    const tableRow = rowFor('予約済みの試験記事');
    await user.click(within(tableRow).getByRole('button', { name: '⋯' }));
    await user.click(
      within(tableRow).getByRole('button', { name: '取り消し' }),
    );

    expect(calls.filter((call) => call.init?.method === 'PUT')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: '取り消す' }));

    await waitRendered(() => {
      const putCalls = calls.filter((call) => call.init?.method === 'PUT');
      expect(
        putCalls.map((call) => ({
          path: call.path,
          body: call.init?.body,
        })),
      ).toEqual([
        {
          path: '/api/tenants/example-corp/deliveries/delivery-0/status',
          body: JSON.stringify({ status: 'canceled' }),
        },
      ]);
    });
  });

  it('shows the failure inside the confirm dialog and keeps the dialog open', async () => {
    installFetch({
      cancelResponse: new Response(
        JSON.stringify({
          error: { code: 'conflict', message: '配信を取り消せません' },
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    });
    window.history.pushState({}, '', '/example-corp/deliveries');
    render(<App />);
    const user = userEvent.setup();
    expect(
      await waitRendered(() => screen.getByText('予約済みの試験記事')),
    ).toBeInTheDocument();

    const tableRow = rowFor('予約済みの試験記事');
    await user.click(within(tableRow).getByRole('button', { name: '⋯' }));
    await user.click(
      within(tableRow).getByRole('button', { name: '取り消し' }),
    );
    await user.click(screen.getByRole('button', { name: '取り消す' }));

    const message = await waitRendered(() =>
      screen.getByText('配信を取り消せません'),
    );
    const dialog = message.closest('.dialog');
    expect(dialog).not.toBeNull();
    expect(
      within(dialog as HTMLElement).getByRole('button', { name: '取り消す' }),
    ).toBeInTheDocument();
  });

  it('renders no cancel action and leaves the list unchanged when the flag is off', async () => {
    installFetch({}, sessionWithFlag(false));
    window.history.pushState({}, '', '/example-corp/deliveries');
    render(<App />);
    expect(
      await waitRendered(() => screen.getByText('予約済みの試験記事')),
    ).toBeInTheDocument();

    const table = within(screen.getByRole('table'));
    expect(table.queryByRole('button', { name: '⋯' })).not.toBeInTheDocument();
    expect(
      table.queryByRole('button', { name: '取り消し' }),
    ).not.toBeInTheDocument();
    expect(table.getByText('予約済み')).toBeInTheDocument();
    expect(table.getByText('送信済み')).toBeInTheDocument();
    expect(screen.getByText('6件')).toBeInTheDocument();
  });

  it("shows the scheduled time in Japan Standard Time", async () => {
    installFetch();
    window.history.pushState({}, "", "/example-corp/deliveries");
    render(<App />);
    await waitRendered(() => screen.getByText("予約済みの試験記事"));
    const cell = rowFor("予約済みの試験記事").querySelector('td[data-label="予約日時"]');
    expect(cell?.textContent).toContain("9:00");
    expect(cell?.textContent).not.toContain("Z");
  });

  it("offers reschedule only on a held delivery and opens the delivery form with its channel", async () => {
    installFetch();
    window.history.pushState({}, "", "/example-corp/deliveries");
    render(<App />);
    const user = userEvent.setup();
    await waitRendered(() => screen.getByText("保留中の試験記事"));

    await user.click(within(rowFor("予約済みの試験記事")).getByRole("button", { name: "⋯" }));
    expect(screen.queryByRole("button", { name: "送る時刻を選び直す" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(within(rowFor("保留中の試験記事")).getByRole("button", { name: "⋯" }));
    await user.click(screen.getByRole("button", { name: "送る時刻を選び直す" }));
    expect(window.location.pathname).toBe("/example-corp/articles/article-4/deliveries/new");
    expect(window.location.search).toBe("?channel=channel-1");
  });
});
