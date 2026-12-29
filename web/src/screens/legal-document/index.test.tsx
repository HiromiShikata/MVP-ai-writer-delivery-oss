import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LegalDocumentGate, LegalDocumentScreen } from './index';
import { waitRendered } from '../../testing/waitRendered';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LegalDocumentScreen', () => {
  it.each([
    {
      name: 'not published',
      status: 200,
      body: { kind: 'terms_of_service', document: null },
      message: 'この文書はまだ公開されていません',
    },
  ])('shows the $name message for the server response', async (scenario) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify(scenario.body), {
            status: scenario.status,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    render(<LegalDocumentScreen kind="terms_of_service" />);

    expect(
      await waitRendered(() => screen.getByText(scenario.message)),
    ).toBeInTheDocument();
  });

  it('navigates to login when the document is not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({}), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route
            path="/terms"
            element={<LegalDocumentScreen kind="terms_of_service" />}
          />
          <Route path="/login" element={<p>ログイン画面</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await waitRendered(() => screen.getByText('ログイン画面')),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('ページが見つかりません'),
    ).not.toBeInTheDocument();
  });

  it('shows a load error for a server error without navigating', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({}), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route
            path="/terms"
            element={<LegalDocumentScreen kind="terms_of_service" />}
          />
          <Route path="/login" element={<p>ログイン画面</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await waitRendered(() => screen.getByText('読み込めませんでした')),
    ).toBeInTheDocument();
    expect(screen.queryByText('ログイン画面')).not.toBeInTheDocument();
  });

  it('shows a load error when the document request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );

    render(<LegalDocumentScreen kind="terms_of_service" />);

    expect(
      await waitRendered(() => screen.getByText('読み込めませんでした')),
    ).toBeInTheDocument();
  });

  it('shows the document body verbatim and renders its effective date in UTC', async () => {
    const body = '第1条\n  本文をそのまま表示する';
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              kind: 'privacy_policy',
              document: {
                version: 4,
                body,
                effectiveFrom: '2026-01-02T23:30:00.000-05:00',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    render(<LegalDocumentScreen kind="privacy_policy" />);

    expect(
      await waitRendered(() =>
        screen.getByText((_, element) => element?.textContent === body),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('施行日 2026-01-03')).toBeInTheDocument();
  });
});

describe('LegalDocumentGate', () => {
  it('navigates to login without requesting a legal document when self-sign-up is disabled', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ selfSignupEnabled: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route
            path="/terms"
            element={<LegalDocumentGate kind="terms_of_service" />}
          />
          <Route path="/login" element={<p>ログイン画面</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await waitRendered(() => screen.getByText('ログイン画面')),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/api/legal-documents/'),
      ),
    ).toBe(false);
  });

  it('renders the published document without navigating when self-sign-up is enabled', async () => {
    const body = '利用規約の本文';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/public-settings')
        return new Response(JSON.stringify({ selfSignupEnabled: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      return new Response(
        JSON.stringify({
          kind: 'terms_of_service',
          document: {
            version: 1,
            body,
            effectiveFrom: '2026-01-02T23:30:00.000-05:00',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route
            path="/terms"
            element={<LegalDocumentGate kind="terms_of_service" />}
          />
          <Route path="/login" element={<p>ログイン画面</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await waitRendered(() => screen.getByText(body)),
    ).toBeInTheDocument();
    expect(screen.getByText('施行日 2026-01-03')).toBeInTheDocument();
    expect(screen.queryByText('ログイン画面')).not.toBeInTheDocument();
  });

  it('shows a load error without navigating when the settings request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );

    render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route
            path="/terms"
            element={<LegalDocumentGate kind="terms_of_service" />}
          />
          <Route path="/login" element={<p>ログイン画面</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await waitRendered(() => screen.getByText('読み込めませんでした')),
    ).toBeInTheDocument();
    expect(screen.queryByText('ログイン画面')).not.toBeInTheDocument();
  });
});

describe('LegalDocumentScreen heading', () => {
  it('shows the title of the document kind as the heading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ kind: 'privacy_policy', document: null }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
      ),
    );

    render(<LegalDocumentScreen kind="privacy_policy" />);

    expect(
      await waitRendered(() =>
        screen.getByRole('heading', { name: 'プライバシーポリシー' }),
      ),
    ).toBeInTheDocument();
  });
});
