import { cleanup, render, screen, within } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { chromium, type Browser } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { App } from './App';
import { waitRendered } from './testing/waitRendered';

const closeTestContexts = async (browser: Browser) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
};

const tenant = {
  slug: 'example-corp',
  name: '架空制作株式会社',
  roleNames: ['Owner'],
  permissions: [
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
  ],
  deliveryChannelIds: [],
  isOwner: true,
};

const superAdminSession = {
  user: {
    id: 'mvp-superadmin',
    name: 'Fixture Owner',
    email: 'sample.owner@example.net',
    isSuperAdmin: true,
    tenants: [
      tenant,
      { ...tenant, slug: 'example-corp-check', name: '架空制作株式会社 検証' },
    ],
  },
};

const ownerSession = {
  user: {
    id: 'mvp-owner',
    name: '架空制作担当者',
    email: 'mvp-owner@example-corp.invalid',
    isSuperAdmin: false,
    tenants: [tenant],
  },
};

function installFetch(
  session: unknown,
  responses: Record<string, unknown> = {},
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'https://writer.example.test').pathname;
    return new Response(
      JSON.stringify(
        path === '/api/session'
          ? session
          : (responses[path] ?? { items: [], total: 0 }),
      ),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SuperAdmin tenant navigation', () => {
  it('uses the tenant query as the selected account tenant and prefixes sidebar links', async () => {
    installFetch(superAdminSession);
    window.history.pushState({}, '', '/account?tenant=example-corp-check');
    render(<App />);

    const select = await waitRendered(() =>
      screen.getByRole('combobox', { name: 'テナント' }),
    );
    expect(select).toHaveValue('example-corp-check');
    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    for (const link of within(sidebar).getAllByRole('link'))
      expect(link).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/example-corp-check\//),
      );
  });

  it('keeps the tenant name and permission-filtered sidebar for a non-SuperAdmin', async () => {
    installFetch({
      user: {
        ...ownerSession.user,
        tenants: [{ ...tenant, permissions: ['seriesArticleView'] }],
      },
    });
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('架空制作株式会社')),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: 'テナント' }),
    ).not.toBeInTheDocument();
    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    expect(within(sidebar).getByRole('link', { name: '連載' })).toHaveAttribute(
      'href',
      '/example-corp/series',
    );
    expect(
      within(sidebar).queryByRole('link', { name: 'ユーザー' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['/example-corp/series', 'example-corp'],
    ['/admin/tenants', 'admin'],
    ['/account', 'example-corp'],
  ])(
    'renders the SuperAdmin tenant select with the selected value on %s',
    async (path, selectedValue) => {
      installFetch(superAdminSession);
      window.history.pushState({}, '', path);
      render(<App />);

      const select = await waitRendered(() =>
        screen.getByRole('combobox', { name: 'テナント' }),
      );
      expect(select).toHaveValue(selectedValue);
      expect(
        within(select).getByRole('option', { name: '架空制作株式会社' }),
      ).toHaveValue('example-corp');
      expect(
        within(select).getByRole('option', { name: '架空制作株式会社 検証' }),
      ).toHaveValue('example-corp-check');
      expect(
        within(select).getByRole('option', { name: 'SuperAdmin' }),
      ).toHaveValue('admin');
    },
  );

  it('shows the full tenant sidebar and navigates to the matching section after a tenant change', async () => {
    installFetch(superAdminSession);
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);

    const select = await waitRendered(() =>
      screen.getByRole('combobox', { name: 'テナント' }),
    );
    const user = await import('@testing-library/user-event').then(
      ({ default: userEvent }) => userEvent.setup(),
    );
    await user.selectOptions(select, 'example-corp-check');
    await waitRendered(() =>
      expect(window.location.pathname).toBe('/example-corp-check/series'),
    );
    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    for (const label of [
      '連載',
      '記事',
      'ライター',
      'レビュアー',
      '素材',
      '配信',
      'ユーザー',
      'ロール',
      'デリバリーチャネル',
    ])
      expect(
        within(sidebar).getByRole('link', { name: label }),
      ).toHaveAttribute(
        'href',
        `/example-corp-check/${label === '連載' ? 'series' : label === '記事' ? 'articles' : label === 'ライター' ? 'writers' : label === 'レビュアー' ? 'reviewers' : label === '素材' ? 'source-materials' : label === '配信' ? 'deliveries' : label === 'ユーザー' ? 'users' : label === 'ロール' ? 'roles' : 'delivery-channels'}`,
      );
  });

  it('reloads users from the selected tenant after switching on the user screen', async () => {
    installFetch(superAdminSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-owner',
            email: 'mvp-owner@example-corp.invalid',
            name: '架空制作担当者',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
      '/api/tenants/example-corp-check/users': {
        items: [
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作検証メンバー',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);

    expect(
      await waitRendered(() =>
        screen.getByText('mvp-owner@example-corp.invalid'),
      ),
    ).toBeInTheDocument();
    const select = await waitRendered(() =>
      screen.getByRole('combobox', { name: 'テナント' }),
    );
    const user = await import('@testing-library/user-event').then(
      ({ default: userEvent }) => userEvent.setup(),
    );
    await user.selectOptions(select, 'example-corp-check');

    expect(
      await waitRendered(() =>
        screen.getByText('mvp-member@example-corp.invalid'),
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('mvp-owner@example-corp.invalid'),
    ).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/example-corp-check/users');
  });

  it('shows the 設定 section label above ユーザー for a SuperAdmin tenant sidebar', async () => {
    installFetch(superAdminSession);
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);

    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    const sectionLabel = within(sidebar).getByText('設定');
    const usersLink = within(sidebar).getByRole('link', { name: 'ユーザー' });
    expect(sectionLabel).toHaveClass('shell-section-label');
    expect(
      Boolean(
        sectionLabel.compareDocumentPosition(usersLink) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
  });

  it('uses the SuperAdmin navigation on admin screens', async () => {
    installFetch(superAdminSession);
    window.history.pushState({}, '', '/admin/tenants');
    render(<App />);

    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    expect(
      await waitRendered(() => screen.getByText('SuperAdmin')),
    ).toBeInTheDocument();
    expect(
      within(sidebar).getByRole('link', { name: 'テナント' }),
    ).toHaveAttribute('href', '/admin/tenants');
    expect(
      within(sidebar).getByRole('link', { name: 'LLM 利用量' }),
    ).toHaveAttribute('href', '/admin/llm-usages');
    expect(
      within(sidebar).queryByRole('link', { name: '連載' }),
    ).not.toBeInTheDocument();
  });
});

describe('user role display', () => {
  it('renders actual role names in the tenant user list', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: ['role-1'],
            roleNames: ['Owner', 'ライター'],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('架空制作メンバー')),
    ).toBeInTheDocument();
    expect(
      screen.getByText('mvp-member@example-corp.invalid'),
    ).toBeInTheDocument();
    expect(screen.getByText('有効')).toBeInTheDocument();
    expect(
      await waitRendered(() => screen.getByText('Owner、ライター')),
    ).toBeInTheDocument();
  });

  it('renders 未割り当て only when the API roleNames array is empty', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('未割り当て')),
    ).toBeInTheDocument();
  });

  it('renders actual role names in the SuperAdmin tenant detail', async () => {
    installFetch(superAdminSession, {
      '/api/admin/tenants/example-corp': {
        tenant: {
          id: 'tenant-1',
          name: '架空制作株式会社',
          slug: 'example-corp',
          status: 'active',
        },
        users: [
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: ['role-1'],
            roleNames: ['Owner', 'ライター'],
            deliveryChannelIds: [],
          },
        ],
      },
    });
    window.history.pushState({}, '', '/admin/tenants/example-corp');
    render(<App />);

    expect(
      await waitRendered(() => screen.getByText('架空制作メンバー')),
    ).toBeInTheDocument();
    expect(
      screen.getByText('mvp-member@example-corp.invalid'),
    ).toBeInTheDocument();
    expect(screen.getByText('有効')).toBeInTheDocument();
    expect(
      await waitRendered(() => screen.getByText('Owner、ライター')),
    ).toBeInTheDocument();
  });
});

describe('mobile user list layout', () => {
  it('removes padding from cards containing responsive tables at mobile width', async () => {
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div class="ui-card-content"><div class="responsive-table">table</div></div>`,
      );
      expect(
        await page
          .locator('.ui-card-content')
          .evaluate((element) => getComputedStyle(element).padding),
      ).toBe('0px');
    } finally {
      await browser.close();
    }
  });

  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.connect(inject('browserWsEndpoint'));
  });
  afterAll(async () => {
    await browser?.close();
  });
  it('keeps every user-list cell and mobile column label at least 14px at 390px', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);
    await waitRendered(() =>
      screen.getByText('mvp-member@example-corp.invalid'),
    );
    const markup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div id="root">${markup}</div>`,
      );
      const sizes = await page
        .locator('.responsive-table td')
        .evaluateAll((cells) =>
          cells.map((cell) => ({
            cell: Number.parseFloat(getComputedStyle(cell).fontSize),
            label: Number.parseFloat(
              getComputedStyle(cell, '::before').fontSize,
            ),
            letterSpacing: getComputedStyle(cell).letterSpacing,
            labelText: getComputedStyle(cell, '::before').content,
          })),
        );
      expect(
        sizes.every(
          (size) =>
            size.cell >= 14 &&
            size.label >= 14 &&
            size.letterSpacing === 'normal',
        ),
      ).toBe(true);
      expect(sizes.map((size) => size.labelText)).toEqual([
        '"ユーザー"',
        '"メール"',
        '"ロール"',
        '"状態"',
        '"操作"',
      ]);
    } finally {
      await closeTestContexts(browser);
    }
  });

  it.each([
    ['/example-corp/users', '架空制作株式会社', 'example-corp'],
    ['/admin/tenants', 'SuperAdmin', 'admin'],
  ])(
    'keeps the selected SuperAdmin tenant text visible on one 390px header line at %s',
    async (path, selectedText, selectedValue) => {
      installFetch({
        ...superAdminSession,
        user: { ...superAdminSession.user, name: 'Fixture Owner' },
      });
      window.history.pushState({}, '', path);
      render(<App />);
      const select = await waitRendered(() =>
        screen.getByRole('combobox', { name: 'テナント' }),
      );
      expect(select).toHaveValue(selectedValue);
      expect(
        await waitRendered(() => screen.getByText('Fixture Owner')),
      ).toBeInTheDocument();
      const markup = document.body.innerHTML;
      const css = await readFile(
        join(process.cwd(), 'web/src/styles/app.css'),
        'utf8',
      );
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        await page.setContent(
          `<style>${css}</style><div id="root">${markup}</div>`,
        );
        const geometry = await page
          .getByRole('combobox', { name: 'テナント' })
          .evaluate((element, text) => {
            const selectElement = element as HTMLSelectElement;
            const style = getComputedStyle(selectElement);
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Canvas is unavailable');
            context.font = style.font;
            return {
              measuredTextWidth: context.measureText(text).width,
              contentBoxWidth:
                selectElement.clientWidth -
                Number.parseFloat(style.paddingLeft) -
                Number.parseFloat(style.paddingRight),
              headerHeight: selectElement.closest('header')?.scrollHeight,
              headerClientHeight: selectElement.closest('header')?.clientHeight,
              documentWidth: document.documentElement.scrollWidth,
              viewportWidth: 390,
            };
          }, selectedText);
        expect(geometry.measuredTextWidth).toBeLessThanOrEqual(
          geometry.contentBoxWidth,
        );
        expect(geometry.headerHeight).toBe(geometry.headerClientHeight);
        expect(geometry.documentWidth).toBeLessThanOrEqual(
          geometry.viewportWidth,
        );
      } finally {
        await closeTestContexts(browser);
      }
    },
  );

  it('keeps both company emails visible on one line at 390px', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-owner',
            email: 'sample.owner@example.net',
            name: '架空制作担当者',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
          {
            id: 'mvp-member',
            email: 'mvp-member@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 2,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);
    await waitRendered(() => screen.getByText('sample.owner@example.net'));
    const markup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div id="root">${markup}</div>`,
      );
      for (const email of [
        'sample.owner@example.net',
        'mvp-member@example-corp.invalid',
      ]) {
        const locator = page.locator(`td:has-text("${email}")`);
        expect(await locator.count()).toBe(1);
        const geometry = await locator.evaluate((element) => {
          const row = element.closest('tr');
          const rect = element.getBoundingClientRect();
          const rowRect = row?.getBoundingClientRect();
          return {
            right: rect.right,
            rowRight: rowRect?.right ?? 0,
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            scrollHeight: element.scrollHeight,
            lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
          };
        });
        expect(geometry.right).toBeLessThanOrEqual(geometry.rowRight);
        expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
        expect(geometry.scrollHeight).toBeLessThanOrEqual(
          geometry.lineHeight * 1.1,
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
    } finally {
      await closeTestContexts(browser);
    }
  });

  it('does not clip long series values or column labels at 390px', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/series': {
        items: [
          {
            id: 'series-1',
            title:
              '架空制作株式会社の展示会レポートを毎週届ける長い連載タイトル',
            writerName: '架空制作ライター',
            articleCount: 1,
            channelName: '架空制作メールマガジン',
            planStatus: 'writing',
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);
    await waitRendered(() =>
      screen.getByText(
        '架空制作株式会社の展示会レポートを毎週届ける長い連載タイトル',
      ),
    );
    const markup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div id="root">${markup}</div>`,
      );
      const cells = await page.locator('td').evaluateAll((elements) =>
        elements.map((element) => {
          const label = getComputedStyle(element, '::before');
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas is unavailable');
          context.font = `${label.fontWeight} ${label.fontSize} ${label.fontFamily}`;
          const labelText = label.content.replace(/^"|"$/g, '');
          return {
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            labelContent: label.content,
            labelWidth: context.measureText(labelText).width,
            labelColumnWidth: Number.parseFloat(
              getComputedStyle(element).gridTemplateColumns.split(' ')[0],
            ),
            labelOverflow: label.overflow,
            labelTextOverflow: label.textOverflow,
          };
        }),
      );
      expect(cells.every((cell) => cell.scrollWidth <= cell.clientWidth)).toBe(
        true,
      );
      expect(
        cells
          .filter(
            (cell) =>
              cell.labelContent !== 'none' && cell.labelContent !== '""',
          )
          .every((cell) => cell.labelWidth <= cell.labelColumnWidth + 1),
      ).toBe(true);
      expect(
        cells
          .filter(
            (cell) =>
              cell.labelContent !== 'none' && cell.labelContent !== '""',
          )
          .every(
            (cell) =>
              cell.labelOverflow !== 'hidden' &&
              cell.labelTextOverflow !== 'ellipsis',
          ),
      ).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
    } finally {
      await closeTestContexts(browser);
    }
  });

  it('does not clip a long user email or column labels at 390px', async () => {
    installFetch(ownerSession, {
      '/api/tenants/example-corp/users': {
        items: [
          {
            id: 'mvp-member',
            email:
              'mvp-member-with-a-very-long-company-address@example-corp.invalid',
            name: '架空制作メンバー',
            status: 'active',
            roleIds: [],
            roleNames: [],
            deliveryChannelIds: [],
          },
        ],
        total: 1,
      },
    });
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);
    await waitRendered(() =>
      screen.getByText(
        'mvp-member-with-a-very-long-company-address@example-corp.invalid',
      ),
    );
    const markup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div id="root">${markup}</div>`,
      );
      const email = page.locator('td', {
        hasText:
          'mvp-member-with-a-very-long-company-address@example-corp.invalid',
      });
      expect(await email.count()).toBe(1);
      const geometry = await email.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
        letterSpacing: getComputedStyle(element).letterSpacing,
        scrollHeight: element.scrollHeight,
        lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
      }));
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
      expect(geometry.fontSize).toBeGreaterThanOrEqual(14);
      expect(geometry.letterSpacing).toBe('normal');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
    } finally {
      await closeTestContexts(browser);
    }
  });

  it('hides the non-SuperAdmin tenant box and keeps the SuperAdmin select on one header line', async () => {
    installFetch(ownerSession);
    window.history.pushState({}, '', '/example-corp/series');
    render(<App />);
    const ownerMarkup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const ownerPage = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await ownerPage.setContent(
        `<style>${css}</style><div id="root">${ownerMarkup}</div>`,
      );
      expect(await ownerPage.locator('.tenant-switcher:visible').count()).toBe(
        0,
      );

      cleanup();
      installFetch(superAdminSession);
      window.history.pushState({}, '', '/example-corp/series');
      render(<App />);
      await waitRendered(() =>
        screen.getByRole('combobox', { name: 'テナント' }),
      );
      const superAdminMarkup = document.body.innerHTML;
      const superAdminPage = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await superAdminPage.setContent(
        `<style>${css}</style><div id="root">${superAdminMarkup}</div>`,
      );
      expect(
        await superAdminPage
          .getByRole('combobox', { name: 'テナント' })
          .isVisible(),
      ).toBe(true);
      expect(
        await superAdminPage
          .locator('header')
          .evaluate((element) => element.scrollHeight <= element.clientHeight),
      ).toBe(true);
    } finally {
      await closeTestContexts(browser);
    }
  });
});

describe('desktop SuperAdmin sidebar layout', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.connect(inject('browserWsEndpoint'));
  });
  afterAll(async () => {
    await browser?.close();
  });
  it('keeps every tenant navigation link on one line with the same width at 1280px', async () => {
    installFetch(superAdminSession);
    window.history.pushState({}, '', '/example-corp/users');
    render(<App />);
    const sidebar = await waitRendered(() => screen.getByRole('complementary'));
    const expectedLabels = [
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
    for (const label of expectedLabels)
      expect(
        within(sidebar).getByRole('link', { name: label }),
      ).toBeInTheDocument();
    const markup = document.body.innerHTML;
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 844 },
      });
      await page.setContent(
        `<style>${css}</style><div id="root">${markup}</div>`,
      );
      const links = await page
        .locator('.desktop-sidebar .shell-nav a')
        .evaluateAll((elements) =>
          elements.map((element) => ({
            label: element.textContent,
            width: element.getBoundingClientRect().width,
            height: element.getBoundingClientRect().height,
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
          })),
        );
      expect(links.map((link) => link.label)).toEqual(expectedLabels);
      expect(new Set(links.map((link) => link.width)).size).toBe(1);
      expect(
        links.every(
          (link) =>
            link.scrollHeight <= link.clientHeight &&
            link.height === link.clientHeight,
        ),
      ).toBe(true);
    } finally {
      await closeTestContexts(browser);
    }
  });
});
