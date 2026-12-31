import { expect, test, type Page } from 'playwright/test';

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

type Scenario = { title: string; timeoutMs?: number; run: (page: Page) => Promise<void> };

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
  {
    title: 'flags off: writer detail has no operations menu',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ライター');
      await page.getByRole('link', { name: 'Sample Writer', exact: true }).first().click();
      await expect(page.getByRole('heading', { name: 'Sample Writer', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: '⋯' })).toHaveCount(0);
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
    title: 'flags on: a held delivery is rescheduled, a past time is refused, and the new time is sent once',
    timeoutMs: 420_000,
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, '配信');
      const held = page.getByRole('row').filter({ hasText: 'Sample Article Two' });
      await expect(held).toContainText('保留');
      await held.getByRole('button', { name: '⋯' }).click();
      await page.getByRole('button', { name: '送る時刻を選び直す', exact: true }).click();
      await expect(page).toHaveURL(/deliveries\/new\?channel=ch-beta$/);
      const picker = page.getByLabel('日時（日本時間）');
      await picker.fill('2020-01-01T10:00');
      await page.getByRole('button', { name: '予約する', exact: true }).click();
      await expect(
        page.getByText('予約の時刻は現在より後の日時で指定してください'),
      ).toBeVisible();
      const sendAt = new Date(Math.ceil((Date.now() + 60_000) / 60_000) * 60_000);
      await picker.fill(new Date(sendAt.getTime() + 9 * 3_600_000).toISOString().slice(0, 16));
      await page.getByRole('button', { name: '予約する', exact: true }).click();
      await expect(page).toHaveURL(/tab=deliveries/);
      const pull = () =>
        page.request.get('/api/delivery-integration/deliveries', {
          headers: { Authorization: 'Bearer FixtureIntegrationToken2026' },
        });
      const pulledIds = async () =>
        ((await (await pull()).json()) as { items: { deliveryId: string }[] }).items.map(
          (item) => item.deliveryId,
        );
      expect(await pulledIds()).not.toContain('delivery-2');
      await expect
        .poll(async () => (await pulledIds()).filter((id) => id === 'delivery-2').length, {
          timeout: sendAt.getTime() - Date.now() + 60_000,
          intervals: [5_000],
        })
        .toBe(1);
      const sent = await page.request.put(
        '/api/delivery-integration/deliveries/delivery-2/sent',
        { headers: { Authorization: 'Bearer FixtureIntegrationToken2026' } },
      );
      expect(sent.status()).toBe(204);
      expect(await pulledIds()).not.toContain('delivery-2');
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
  {
    title: 'flags on: writer profile edit saves the name and persona that the article shows',
    run: async (page) => {
      await signInAsOwner(page);
      await openNav(page, 'ライター');
      await page.getByRole('link', { name: 'Sample Writer', exact: true }).first().click();
      await page.getByRole('button', { name: '⋯' }).click();
      await page.getByRole('button', { name: 'ライターを直す', exact: true }).click();
      await page.getByRole('textbox', { name: '名前' }).fill('Sample Writer Edited');
      await page.getByRole('textbox', { name: '人物像' }).fill('Edited persona for the e2e check');
      await page.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Sample Writer Edited', exact: true })).toBeVisible();
      await expect(page.getByText('Edited persona for the e2e check')).toBeVisible();
      await openNav(page, '記事');
      await page.getByRole('link', { name: DELIVERY_ARTICLE, exact: true }).first().click();
      await page.getByRole('button', { name: 'ライターと読者', exact: true }).click();
      await expect(page.getByRole('link', { name: 'Sample Writer Edited', exact: true })).toBeVisible();
      await expect(page.getByText('Edited persona for the e2e check')).toBeVisible();
    },
  },
];

const scenarios: Scenario[] = flag === 'on' ? onScenarios : offScenarios;

test.describe(`web operation flags ${flag} (tenant ${TENANT})`, () => {
  for (const scenario of scenarios) {
    test(scenario.title, async ({ page }) => {
      if (scenario.timeoutMs) test.setTimeout(scenario.timeoutMs);
      await scenario.run(page);
    });
  }
});
