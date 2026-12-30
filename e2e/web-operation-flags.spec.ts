import { expect, test, type Page } from 'playwright/test';

// Golden paths of the feature-flag-gated web operations. The same file runs with the flags
// OFF and ON; E2E_WEB_OPERATION_FLAGS selects which scenario set is registered. The worker
// flags come from e2e/support/start-worker.mjs, so no repository file changes between runs.
const flag = process.env.E2E_WEB_OPERATION_FLAGS;
if (flag !== 'on' && flag !== 'off') {
  throw new Error('E2E_WEB_OPERATION_FLAGS must be "on" or "off"');
}

const TENANT = 'example-corp';
const OWNER = { email: 'owner@example.com', password: 'FixtureOwnerPassword2026!' };
const DELIVERY_ARTICLE = 'Sample Article One';

async function signInAsOwner(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(OWNER.email);
  await page.getByLabel('パスワード').fill(OWNER.password);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'ユーザー', exact: true }).first(),
  ).toBeVisible({ timeout: 20_000 });
}

async function openNav(page: Page, label: string): Promise<void> {
  await page.getByRole('link', { name: label, exact: true }).first().click();
}

type Scenario = { title: string; run: (page: Page) => Promise<void> };

const offScenarios: Scenario[] = [
  {
    title: 'flags off: role detail of the owner role shows the granted permission count',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ロール');
      await page
        .getByRole('row')
        .filter({ hasText: 'Owner' })
        .getByRole('link')
        .first()
        .click();
      await expect(page.locator('h2', { hasText: '権限' })).toContainText(
        '/ 10 件',
      );
    },
  },
  {
    title: 'flags off: delivery list rows have no cancel menu',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, '配信');
      const row = page.getByRole('row').filter({ hasText: DELIVERY_ARTICLE });
      await expect(row).toBeVisible();
      await expect(row).toContainText('予約済み');
      await expect(row.getByRole('button')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '⋯' })).toHaveCount(0);
      await expect(
        page.getByRole('columnheader', { name: '操作' }),
      ).toHaveCount(0);
    },
  },
  {
    title: 'flags off: user list has no CSV import menu',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ユーザー');
      await expect(
        page.getByRole('heading', { name: /ユーザー一覧/ }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: '⋯' })).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'CSV で一括登録' }),
      ).toHaveCount(0);
    },
  },
  {
    title: 'flags off: delivery channel list has no CSV import menu',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'デリバリーチャネル');
      await expect(
        page.getByRole('heading', { name: /デリバリーチャネル一覧/ }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: '⋯' })).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'CSV で一括登録' }),
      ).toHaveCount(0);
    },
  },
];

const onScenarios: Scenario[] = [
  {
    title: 'flags on: cancelling a scheduled delivery shows the cancelled state',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, '配信');
      const row = page.getByRole('row').filter({ hasText: DELIVERY_ARTICLE });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '⋯' }).click();
      await page.getByRole('button', { name: '取り消し', exact: true }).click();
      await expect(page.getByText('配信を取り消す', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: '取り消す', exact: true }).click();
      await expect(row.locator('td[data-label="状態"]')).toHaveText('取り消し');
    },
  },
  {
    title: 'flags on: writer style guide page shows the generation button',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ライター');
      await page.getByRole('link', { name: 'Sample Writer' }).first().click();
      await page
        .getByRole('button', { name: 'ライタースタイルガイド', exact: true })
        .click();
      await expect(
        page.getByRole('button', { name: 'ライタースタイルガイドを生成', exact: true }),
      ).toBeVisible();
    },
  },
  {
    title: 'flags on: user CSV import previews and commits a row',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ユーザー');
      await page.getByRole('button', { name: '⋯' }).click();
      await page.getByRole('button', { name: 'CSV で一括登録', exact: true }).click();
      await page.getByLabel('CSV ファイル').setInputFiles({
        name: 'users.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'email,role,delivery_channels\nnew-user@example.com,Sample Reviewer,Sample Channel Alpha\n',
        ),
      });
      const previewRow = page.getByRole('row').filter({ hasText: 'new-user@example.com' });
      await expect(previewRow).toContainText('新規');
      await page.getByRole('button', { name: '登録する', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('1 件を招待し');
    },
  },
  {
    title: 'flags on: delivery channel CSV import creates a channel listed in the table',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'デリバリーチャネル');
      await page.getByRole('button', { name: '⋯' }).click();
      await page.getByRole('button', { name: 'CSV で一括登録', exact: true }).click();
      await page.getByLabel('CSV ファイル').setInputFiles({
        name: 'channels.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'name,reader_description\nSample Channel Gamma,Sample reader group G\n',
        ),
      });
      await expect(
        page.getByRole('row').filter({ hasText: 'Sample Channel Gamma' }),
      ).toContainText('新規');
      await page.getByRole('button', { name: '登録する', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('1 件を新規に登録');
      await page.getByRole('button', { name: '閉じる', exact: true }).click();
      await expect(
        page.getByRole('cell', { name: 'Sample Channel Gamma', exact: true }),
      ).toBeVisible();
    },
  },
];

const scenarios: Scenario[] = flag === 'on' ? onScenarios : offScenarios;

test.describe(`web operation flags ${flag} (tenant ${TENANT})`, () => {
  for (const scenario of scenarios) {
    test(scenario.title, async ({ page }) => {
      await scenario.run(page);
    });
  }
});
