import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { pendingRequests, waitRendered } from './testing/waitRendered';
import { warmUpScreen } from './testing/warmUpScreen';

const origin = 'https://writer.example.test';

type MockRoute = { status: number; body: unknown };

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const trackFetch =
  (
    fetcher: (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => Promise<Response>,
  ) =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    pendingRequests.count += 1;
    try {
      return await fetcher(input, init);
    } finally {
      pendingRequests.count -= 1;
    }
  };

const installFetch = (routes: Record<string, MockRoute>) => {
  const fetchMock = vi.fn(
    trackFetch(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), origin).pathname;
      const method = init?.method ?? 'GET';
      const route = routes[`${method} ${path}`] ?? {
        status: 404,
        body: { error: { code: 'not_found', message: 'not found' } },
      };
      return jsonResponse(route.status, route.body);
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const requestPaths = (fetchMock: ReturnType<typeof installFetch>) =>
  fetchMock.mock.calls.map(
    ([input]) => new URL(String(input), origin).pathname,
  );

const postCallsTo = (
  fetchMock: ReturnType<typeof installFetch>,
  path: string,
) =>
  fetchMock.mock.calls.filter(
    ([input, init]) =>
      new URL(String(input), origin).pathname === path &&
      init?.method === 'POST',
  );

const unauthenticatedRoutes: Record<string, MockRoute> = {
  'GET /api/session': {
    status: 401,
    body: { error: { code: 'unauthorized', message: 'ログインが必要です' } },
  },
};

const legalDocumentRoutes: Record<string, MockRoute> = {
  'GET /api/legal-documents/terms_of_service': {
    status: 200,
    body: {
      kind: 'terms_of_service',
      document: {
        id: 'terms-v3',
        kind: 'terms_of_service',
        version: 3,
        body: '利用規約本文',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      },
    },
  },
  'GET /api/legal-documents/privacy_policy': {
    status: 200,
    body: {
      kind: 'privacy_policy',
      document: {
        id: 'privacy-v5',
        kind: 'privacy_policy',
        version: 5,
        body: 'プライバシーポリシー本文',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      },
    },
  },
  'GET /api/legal-documents/specified_commercial_transactions': {
    status: 200,
    body: {
      kind: 'specified_commercial_transactions',
      document: {
        id: 'specified-v7',
        kind: 'specified_commercial_transactions',
        version: 7,
        body: '特定商取引法に基づく表記本文',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      },
    },
  },
};

const signupPassword = 'FixtureApplicantPassword2026';

const fillSignupForm = async () => {
  await waitRendered(() =>
    expect(
      screen.getByRole('button', { name: '確認メールを送る' }),
    ).toBeEnabled(),
  );
  await userEvent.type(
    await waitRendered(() => screen.getByLabelText('お名前')),
    '試験 申込者',
  );
  await userEvent.type(
    screen.getByLabelText('メールアドレス'),
    'applicant@example.test',
  );
  await userEvent.type(screen.getByLabelText('組織名'), '試験 株式会社');
  await userEvent.type(screen.getByLabelText('パスワード'), signupPassword);
  for (const checkbox of screen.getAllByRole('checkbox')) {
    await userEvent.click(checkbox);
  }
};

const renderSignupScreen = async (routes: Record<string, MockRoute>) => {
  const fetchMock = installFetch({ ...unauthenticatedRoutes, ...routes });
  window.history.pushState({}, '', '/signup');
  render(<App />);
  await waitRendered(() => screen.getByLabelText('組織名'));
  await waitRendered(() => {
    expect(requestPaths(fetchMock)).toEqual(
      expect.arrayContaining([
        '/api/legal-documents/terms_of_service',
        '/api/legal-documents/privacy_policy',
        '/api/legal-documents/specified_commercial_transactions',
      ]),
    );
    expect(
      screen.getByRole('button', { name: '確認メールを送る' }),
    ).toBeEnabled();
  });
};

const submitSignupForm = () => {
  const form = document.querySelector('form');
  if (!form) throw new Error('sign-up form is not rendered');
  fireEvent.submit(form);
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  installFetch({
    ...unauthenticatedRoutes,
    'GET /api/public-settings': {
      status: 200,
      body: { selfSignupEnabled: true, accountSecurityEnabled: false },
    },
    ...legalDocumentRoutes,
  });
  await warmUpScreen(
    '/login',
    () => screen.queryByLabelText('メールアドレス') !== null,
  );

  installFetch({
    ...unauthenticatedRoutes,
    'GET /api/public-settings': {
      status: 200,
      body: { selfSignupEnabled: true, accountSecurityEnabled: false },
    },
    ...legalDocumentRoutes,
  });
  await warmUpScreen(
    '/signup',
    () => screen.queryByLabelText('組織名') !== null,
  );

  installFetch({
    ...unauthenticatedRoutes,
    'GET /api/public-settings': {
      status: 200,
      body: { selfSignupEnabled: true, accountSecurityEnabled: false },
    },
    'POST /api/signup-verifications': {
      status: 201,
      body: { tenantSlug: 'shiken-kaisha' },
    },
  });
  await warmUpScreen(
    '/signup/verify?token=abc',
    () => screen.queryByText('申込みが完了しました') !== null,
  );

  installFetch({
    'GET /api/session': {
      status: 200,
      body: {
        user: {
          id: 'user-super-admin',
          name: '管理者',
          email: 'admin@example.test',
          isSuperAdmin: true,
          tenants: [],
        },
      },
    },
    'GET /api/admin/tenants': {
      status: 200,
      body: { items: [], total: 0 },
    },
  });
  await warmUpScreen(
    '/admin/tenants',
    () => screen.queryByRole('heading', { name: 'テナント' }) !== null,
  );

  installFetch({
    'GET /api/session': {
      status: 200,
      body: {
        user: {
          id: 'user-owner',
          name: '試験 申込者',
          email: 'applicant@example.test',
          isSuperAdmin: false,
          tenants: [
            {
              slug: 'shiken-kaisha',
              name: '試験 株式会社',
              roleNames: ['Owner'],
              permissions: [],
              deliveryChannelIds: [],
              isOwner: true,
            },
          ],
        },
      },
    },
    'GET /api/tenants/shiken-kaisha/articles': {
      status: 403,
      body: {
        error: {
          code: 'tenant_unpaid',
          message: 'お支払いが完了していないため利用できません',
        },
      },
    },
  });
  await warmUpScreen(
    '/shiken-kaisha/articles',
    () =>
      screen.queryByRole('heading', { name: 'お支払いが必要です' }) !== null,
  );
});

describe('login screen sign-up link', () => {
  it('shows the sign-up link when public settings enable self sign-up', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      'GET /api/public-settings': {
        status: 200,
        body: { selfSignupEnabled: true, accountSecurityEnabled: false },
      },
    });
    window.history.pushState({}, '', '/login');

    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByRole('link', { name: '新規申込み' }),
      ),
    ).toBeInTheDocument();
  });

  it('hides the sign-up link when public settings disable self sign-up', async () => {
    const fetchMock = installFetch({
      ...unauthenticatedRoutes,
      'GET /api/public-settings': {
        status: 200,
        body: { selfSignupEnabled: false, accountSecurityEnabled: false },
      },
    });
    window.history.pushState({}, '', '/login');

    render(<App />);
    await waitRendered(() => screen.getByLabelText('メールアドレス'));
    await waitRendered(() =>
      expect(requestPaths(fetchMock)).toContain('/api/public-settings'),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.queryAllByRole('link', { name: '新規申込み' })).toHaveLength(
      0,
    );
  });
});

describe('sign-up screen', () => {
  it.each(['メールアドレス', 'お名前', '組織名', 'パスワード'])(
    'shows a field labelled %s',
    async (label) => {
      await renderSignupScreen(legalDocumentRoutes);

      expect(screen.getByLabelText(label)).toBeInTheDocument();
    },
  );

  it('shows three consent checkboxes and links to each public legal page', async () => {
    await renderSignupScreen(legalDocumentRoutes);

    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(
      screen.getByRole('heading', { name: '新規申込み' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('記事配信')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '確認メールを送る' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'ログイン画面へ' }),
    ).toHaveAttribute('href', '/login');
    expect(
      screen.queryByLabelText('パスワード（確認）'),
    ).not.toBeInTheDocument();
    const hrefs = (await waitRendered(() => screen.getAllByRole('link'))).map(
      (link) => link.getAttribute('href'),
    );
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/legal/terms',
        '/legal/privacy',
        '/legal/specified-commercial-transactions',
      ]),
    );
  });

  it('asks no question about whether the applicant is a business', async () => {
    await renderSignupScreen(legalDocumentRoutes);

    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByLabelText(/法人|個人/)).toHaveLength(0);
  });
});

describe('sign-up submission', () => {
  it('keeps submission disabled until all legal documents load', async () => {
    let releaseTerms: (response: Response) => void = () => undefined;
    const termsResponse = new Promise<Response>((resolve) => {
      releaseTerms = resolve;
    });
    const fetchMock = vi.fn(
      trackFetch(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), origin).pathname;
        const method = init?.method ?? 'GET';
        if (
          method === 'GET' &&
          path === '/api/legal-documents/terms_of_service'
        ) {
          return termsResponse;
        }
        const route = {
          ...unauthenticatedRoutes,
          ...legalDocumentRoutes,
          'POST /api/signup-requests': {
            status: 202,
            body: { accepted: true },
          },
        }[`${method} ${path}`] ?? {
          status: 404,
          body: { error: { code: 'not_found', message: 'not found' } },
        };
        return jsonResponse(route.status, route.body);
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    window.history.pushState({}, '', '/signup');
    render(<App />);
    await waitRendered(() => screen.getByLabelText('組織名'));
    await waitRendered(() =>
      expect(requestPaths(fetchMock)).toEqual(
        expect.arrayContaining([
          '/api/legal-documents/terms_of_service',
          '/api/legal-documents/privacy_policy',
          '/api/legal-documents/specified_commercial_transactions',
        ]),
      ),
    );

    expect(
      screen.getByRole('button', { name: '確認メールを送る' }),
    ).toBeDisabled();
    submitSignupForm();
    expect(postCallsTo(fetchMock, '/api/signup-requests')).toHaveLength(0);
    expect(
      screen.queryByText('利用規約などが未公開のため申込みできません'),
    ).not.toBeInTheDocument();

    await act(async () => {
      releaseTerms(
        jsonResponse(
          200,
          legalDocumentRoutes['GET /api/legal-documents/terms_of_service'].body,
        ),
      );
    });
    await waitRendered(() =>
      expect(
        screen.getByRole('button', { name: '確認メールを送る' }),
      ).toBeEnabled(),
    );
  });

  it('posts the consent versions from the legal document responses and shows the sent message on 202', async () => {
    const fetchMock = installFetch({
      ...unauthenticatedRoutes,
      ...legalDocumentRoutes,
      'POST /api/signup-requests': {
        status: 202,
        body: { accepted: true },
      },
    });
    window.history.pushState({}, '', '/signup');
    render(<App />);
    await fillSignupForm();

    submitSignupForm();

    expect(
      await waitRendered(() => screen.getByText('確認メールを送りました')),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'applicant@example.test に届いたリンクを開くと申込みが完了します。',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('リンクの有効期限：24時間')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'ログイン画面へ' }),
    ).toHaveAttribute('href', '/login');
    const [postCall] = postCallsTo(fetchMock, '/api/signup-requests');
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual(
      expect.objectContaining({
        consent: {
          termsOfServiceVersion: 3,
          privacyPolicyVersion: 5,
          specifiedCommercialTransactionsVersion: 7,
        },
      }),
    );
  });

  it('does not show document versions on its consent checkbox labels', async () => {
    await renderSignupScreen(legalDocumentRoutes);

    await waitRendered(() =>
      expect(document.body.textContent).toContain('利用規約に同意する'),
    );
    expect(document.body.textContent).toContain(
      'プライバシーポリシーに同意する',
    );
    expect(document.body.textContent).toContain(
      '特定商取引法に基づく表記に同意する',
    );
    expect(document.body.textContent).not.toContain('第3版');
    expect(document.body.textContent).not.toContain('第5版');
    expect(document.body.textContent).not.toContain('第7版');
  });

  it('shows the rate limit message when the API answers 429 signup_rate_limited', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      ...legalDocumentRoutes,
      'POST /api/signup-requests': {
        status: 429,
        body: {
          error: {
            code: 'signup_rate_limited',
            message:
              '同じメールアドレスへの申込みは10分ほど空けてから再度お試しください',
          },
        },
      },
    });
    window.history.pushState({}, '', '/signup');
    render(<App />);
    await fillSignupForm();

    submitSignupForm();

    expect(
      await waitRendered(() =>
        screen.getByText(
          '同じメールアドレスへの申込みは10分ほど空けてから再度お試しください',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('確認メールを送りました')).toBeNull();
  });

  it('posts the versions loaded when the form opened, not versions published afterwards', async () => {
    const routes: Record<string, MockRoute> = {
      ...unauthenticatedRoutes,
      ...legalDocumentRoutes,
      'POST /api/signup-requests': { status: 202, body: { accepted: true } },
    };
    const fetchMock = installFetch(routes);
    window.history.pushState({}, '', '/signup');
    render(<App />);
    await waitRendered(() => screen.getByLabelText('組織名'));
    await waitRendered(() => {
      expect(requestPaths(fetchMock)).toEqual(
        expect.arrayContaining([
          '/api/legal-documents/terms_of_service',
          '/api/legal-documents/privacy_policy',
          '/api/legal-documents/specified_commercial_transactions',
        ]),
      );
      expect(
        screen.getByRole('button', { name: '確認メールを送る' }),
      ).toBeEnabled();
    });
    routes['GET /api/legal-documents/terms_of_service'] = {
      status: 200,
      body: {
        kind: 'terms_of_service',
        document: {
          id: 'terms-v4',
          kind: 'terms_of_service',
          version: 4,
          body: '改定後の利用規約本文',
          effectiveFrom: '2026-06-01T00:00:00.000Z',
        },
      },
    };
    await fillSignupForm();

    submitSignupForm();

    expect(
      await waitRendered(() => screen.getByText('確認メールを送りました')),
    ).toBeInTheDocument();
    const [postCall] = postCallsTo(fetchMock, '/api/signup-requests');
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual(
      expect.objectContaining({
        consent: expect.objectContaining({ termsOfServiceVersion: 3 }),
      }),
    );
  });

  it('submits without a password confirmation field', async () => {
    const fetchMock = installFetch({
      ...unauthenticatedRoutes,
      ...legalDocumentRoutes,
      'POST /api/signup-requests': {
        status: 202,
        body: { accepted: true },
      },
    });
    window.history.pushState({}, '', '/signup');
    render(<App />);
    await fillSignupForm();

    submitSignupForm();

    expect(
      await waitRendered(() => screen.getByText('確認メールを送りました')),
    ).toBeInTheDocument();
    expect(postCallsTo(fetchMock, '/api/signup-requests')).toHaveLength(1);
  });
});

describe('sign-up verification screen', () => {
  it('posts the token from the link to the verification API', async () => {
    const fetchMock = installFetch({
      ...unauthenticatedRoutes,
      'POST /api/signup-verifications': {
        status: 201,
        body: { tenantSlug: 'shiken-kaisha' },
      },
    });
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(<App />);

    await waitRendered(() => screen.getByText('申込みが完了しました'));
    const [postCall] = postCallsTo(fetchMock, '/api/signup-verifications');
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ token: 'abc' });
  });

  it('shows a link to the new tenant article list after verification succeeds', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      'POST /api/signup-verifications': {
        status: 201,
        body: { tenantSlug: 'shiken-kaisha' },
      },
    });
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByRole('link', { name: /記事一覧へ/ }),
      ),
    ).toHaveAttribute('href', '/shiken-kaisha/articles');
  });

  it('shows the invalid link message when verification returns 400', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      'POST /api/signup-verifications': {
        status: 400,
        body: { error: { code: 'invalidToken', message: 'invalid token' } },
      },
    });
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByText(
          'この確認リンクは無効、使用済み、または期限切れです。',
        ),
      ),
    ).toBeInTheDocument();
  });

  it('asks the applicant to apply again when legal documents changed after submission', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      'POST /api/signup-verifications': {
        status: 409,
        body: {
          error: {
            code: 'legal_document_version_changed',
            message: 'legal documents changed',
          },
        },
      },
    });
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByText(
          '利用規約などが更新されたため、この確認リンクは使えません。もう一度申し込んでください',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '申込み画面へ' })).toHaveAttribute(
      'href',
      '/signup',
    );
    expect(
      screen.queryByText(
        '確認できませんでした。時間をおいて再度お試しください',
      ),
    ).not.toBeInTheDocument();
  });

  it('verifies the token exactly once and shows success under React.StrictMode', async () => {
    let verificationCalls = 0;
    const fetchMock = vi.fn(
      trackFetch(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), origin).pathname;
        const method = init?.method ?? 'GET';
        if (method === 'POST' && path === '/api/signup-verifications') {
          verificationCalls += 1;
          return verificationCalls === 1
            ? jsonResponse(201, { tenantSlug: 'shiken-kaisha' })
            : jsonResponse(400, {
                error: { code: 'invalidToken', message: 'invalid token' },
              });
        }
        if (path === '/api/public-settings') {
          return jsonResponse(200, { selfSignupEnabled: true });
        }
        if (path === '/api/session') {
          return jsonResponse(401, {
            error: { code: 'unauthorized', message: 'ログインが必要です' },
          });
        }
        return jsonResponse(404, {
          error: { code: 'not_found', message: 'not found' },
        });
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    await waitRendered(() => screen.getByText('申込みが完了しました'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(
      screen.queryByText(
        'この確認リンクは無効、使用済み、または期限切れです。',
      ),
    ).not.toBeInTheDocument();
    expect(postCallsTo(fetchMock, '/api/signup-verifications')).toHaveLength(1);
  });
});

describe('self sign-up screens while the selfSignupEnabled flag is off', () => {
  it.each([
    { name: 'sign-up screen', path: '/signup' },
    { name: 'verification screen', path: '/signup/verify?token=abc' },
  ])(
    'renders the login screen and calls no sign-up API on the $name',
    async ({ path }) => {
      const fetchMock = installFetch({
        ...unauthenticatedRoutes,
        ...legalDocumentRoutes,
        'GET /api/public-settings': {
          status: 200,
          body: { selfSignupEnabled: false, accountSecurityEnabled: false },
        },
        'POST /api/signup-requests': {
          status: 202,
          body: { accepted: true },
        },
        'POST /api/signup-verifications': {
          status: 201,
          body: { tenantSlug: 'shiken-kaisha' },
        },
      });
      window.history.pushState({}, '', path);

      render(<App />);

      expect(
        await waitRendered(() =>
          screen.getByRole('button', { name: 'ログイン' }),
        ),
      ).toBeInTheDocument();
      await waitRendered(() =>
        expect(requestPaths(fetchMock)).toContain('/api/public-settings'),
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(screen.queryByLabelText('お名前')).not.toBeInTheDocument();
      expect(postCallsTo(fetchMock, '/api/signup-requests')).toHaveLength(0);
      expect(postCallsTo(fetchMock, '/api/signup-verifications')).toHaveLength(
        0,
      );
    },
  );
});

describe('self sign-up screens while the selfSignupEnabled flag is on', () => {
  it('renders the sign-up form on the sign-up path', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      ...legalDocumentRoutes,
      'GET /api/public-settings': {
        status: 200,
        body: { selfSignupEnabled: true, accountSecurityEnabled: false },
      },
    });
    window.history.pushState({}, '', '/signup');

    render(<App />);

    expect(
      await waitRendered(() => screen.getByLabelText('お名前')),
    ).toBeInTheDocument();
  });

  it('renders the verification view on the verification path', async () => {
    installFetch({
      ...unauthenticatedRoutes,
      'GET /api/public-settings': {
        status: 200,
        body: { selfSignupEnabled: true, accountSecurityEnabled: false },
      },
      'POST /api/signup-verifications': {
        status: 201,
        body: { tenantSlug: 'shiken-kaisha' },
      },
    });
    window.history.pushState({}, '', '/signup/verify?token=abc');

    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('申込みが完了しました')),
    ).toBeInTheDocument();
  });
});

describe('unpaid tenant notice', () => {
  it('shows 未払い for an unpaid tenant in the SuperAdmin tenant list', async () => {
    installFetch({
      'GET /api/session': {
        status: 200,
        body: {
          user: {
            id: 'user-super-admin',
            name: '管理者',
            email: 'admin@example.test',
            isSuperAdmin: true,
            tenants: [],
          },
        },
      },
      'GET /api/admin/tenants': {
        status: 200,
        body: {
          items: [
            {
              id: 'tenant-unpaid',
              name: '未払い組織',
              slug: 'unpaid-tenant',
              status: 'unpaid',
            },
          ],
          total: 1,
        },
      },
    });
    window.history.pushState({}, '', '/admin/tenants');

    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('未払い')),
    ).toBeInTheDocument();
  });

  it('shows the payment notice on a tenant screen when the API answers tenant_unpaid', async () => {
    installFetch({
      'GET /api/session': {
        status: 200,
        body: {
          user: {
            id: 'user-owner',
            name: '試験 申込者',
            email: 'applicant@example.test',
            isSuperAdmin: false,
            tenants: [
              {
                slug: 'shiken-kaisha',
                name: '試験 株式会社',
                roleNames: ['Owner'],
                permissions: [],
                deliveryChannelIds: [],
                isOwner: true,
              },
            ],
          },
        },
      },
      'GET /api/tenants/shiken-kaisha/articles': {
        status: 403,
        body: {
          error: {
            code: 'tenant_unpaid',
            message: 'お支払いが完了していないため利用できません',
          },
        },
      },
    });
    window.history.pushState({}, '', '/shiken-kaisha/articles');

    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByRole('heading', { name: 'お支払いが必要です' }),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('読み込み中')).not.toBeInTheDocument();
  });
});
