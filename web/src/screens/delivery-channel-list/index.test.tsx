import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider } from '../../lib/useSession';
import DeliveryChannelList from './index';
import { waitRendered } from '../../testing/waitRendered';

const installFetch = (csvBulkImportEnabled = true) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      if (path === '/api/session') {
        return new Response(
          JSON.stringify({
            user: {
              id: 'user-1',
              name: 'Owner',
              email: 'owner@example.test',
              isSuperAdmin: false,
              tenants: [
                {
                  slug: 'example-corp',
                  name: '試験 太郎',
                  roleNames: ['Owner'],
                  permissions: ['deliveryChannelManagement'],
                  deliveryChannelIds: [],
                  isOwner: true,
                },
              ],
              csvBulkImportEnabled,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('delivery channel list CSV import menu', () => {
  it('opens the CSV dialog from the ellipsis menu', async () => {
    installFetch();
    render(
      <MemoryRouter initialEntries={['/example-corp/delivery-channels']}>
        <SessionProvider>
          <Routes>
            <Route
              path="/:slug/delivery-channels"
              element={<DeliveryChannelList />}
            />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    await waitRendered(() => screen.getByText('デリバリーチャネル一覧'));
    await userEvent.click(screen.getByRole('button', { name: '⋯' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'CSV で一括登録' }),
    );
    expect(
      screen.getByRole('heading', { name: 'CSV で一括登録' }),
    ).toBeVisible();
  });

  it.each([
    [false, false],
    [true, true],
  ])(
    'renders the ellipsis menu button according to CSV import availability',
    async (csvBulkImportEnabled, expectedVisible) => {
      installFetch(csvBulkImportEnabled);
      render(
        <MemoryRouter initialEntries={['/example-corp/delivery-channels']}>
          <SessionProvider>
            <Routes>
              <Route
                path="/:slug/delivery-channels"
                element={<DeliveryChannelList />}
              />
            </Routes>
          </SessionProvider>
        </MemoryRouter>,
      );
      await waitRendered(() => screen.getByText('デリバリーチャネル一覧'));
      expect(screen.queryByRole('button', { name: '⋯' }) !== null).toBe(
        expectedVisible,
      );
    },
  );
});

describe('delivery channel list CSV import keeps the dialog while the list reloads', () => {
  it('keeps the committed result visible while the list is read again', async () => {
    let listCalls = 0;
    const csvRows = [
      {
        line: 2,
        name: '架空テスト配信A',
        readerDescription: 'テスト用',
        outcome: { kind: 'create' },
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path === '/api/session') {
          return new Response(
            JSON.stringify({
              user: {
                id: 'user-1',
                name: 'Owner',
                email: 'owner@example.test',
                isSuperAdmin: false,
                tenants: [
                  {
                    slug: 'example-corp',
                    name: '試験 太郎',
                    roleNames: ['Owner'],
                    permissions: ['deliveryChannelManagement'],
                    deliveryChannelIds: [],
                    isOwner: true,
                  },
                ],
                csvBulkImportEnabled: true,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (path.endsWith('/delivery-channels/csv-import')) {
          const commit = JSON.parse(String(init?.body)).commit === true;
          return new Response(
            JSON.stringify({
              rows: csvRows,
              createdCount: 1,
              updatedCount: 0,
              errorCount: 0,
              commit,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        listCalls += 1;
        if (listCalls > 1) return new Promise<Response>(() => undefined);
        return new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    render(
      <MemoryRouter initialEntries={['/example-corp/delivery-channels']}>
        <SessionProvider>
          <Routes>
            <Route
              path="/:slug/delivery-channels"
              element={<DeliveryChannelList />}
            />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    await waitRendered(() =>
      screen.getByRole('heading', { name: /デリバリーチャネル一覧/ }),
    );
    await userEvent.click(
      await waitRendered(() => screen.getByRole('button', { name: '⋯' })),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'CSV で一括登録' }),
    );
    const csvFile = new File(
      ['name,reader_description\n架空テスト配信A,テスト用\n'],
      'channels.csv',
      { type: 'text/csv' },
    );
    fireEvent.change(screen.getByLabelText('CSV ファイル'), {
      target: { files: [csvFile] },
    });
    await waitRendered(() => screen.getByText(/架空テスト配信A/));
    await userEvent.click(
      await waitRendered(() =>
        screen.getByRole('button', { name: '登録する' }),
      ),
    );
    expect(
      await waitRendered(() => screen.getByText(/1 件を新規に登録/)),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'CSV で一括登録' }),
    ).toBeVisible();
    expect(screen.getByText(/1 件を新規に登録/)).toBeVisible();
  });
});

describe("delivery channel list keeps main's loading view unless the CSV import flag is on", () => {
  const installPendingList = (csvBulkImportEnabled: boolean) => {
    installFetch(csvBulkImportEnabled);
    const base = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), 'https://writer.example.test')
          .pathname;
        if (path.endsWith('/users') || path.endsWith('/delivery-channels'))
          return new Promise<Response>(() => undefined);
        return base(input, init);
      }),
    );
  };
  it.each([
    [false, false],
    [true, true],
  ])(
    'shows the header during loading only when csvBulkImportEnabled=%s is %s',
    async (csvBulkImportEnabled, headerShown) => {
      installPendingList(csvBulkImportEnabled);
      render(
        <MemoryRouter initialEntries={['/example-corp/delivery-channels']}>
          <SessionProvider>
            <Routes>
              <Route
                path="/:slug/delivery-channels"
                element={<DeliveryChannelList />}
              />
            </Routes>
          </SessionProvider>
        </MemoryRouter>,
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(
        screen.queryByRole('link', { name: '＋デリバリーチャネルを作成' }) !==
          null,
      ).toBe(headerShown);
    },
  );
});
