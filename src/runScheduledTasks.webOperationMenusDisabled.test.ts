import { describe, expect, it } from 'vitest';
import { runScheduledTasks } from './runScheduledTasks';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  initialAccounts,
  signIn,
  type DatabaseSnapshot,
} from './testing/app';
import {
  createPreparation,
  registerPreparationHooks,
} from './testing/preparation';

const post = (body: unknown, cookie?: string) => ({
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...(cookie ? { Cookie: cookie } : {}),
  },
  body: JSON.stringify(body),
});

const seriesFixture: {
  snapshot?: DatabaseSnapshot;
  setupSucceeded: boolean;
  seriesStatus?: number;
} = { setupSucceeded: false };

registerPreparationHooks(
  createPreparation([
    async () => {
      const { app, dependencies } = await createTestingApp({
        reviewSeverities: [2],
        webOperationMenusEnabled: false,
      });
      const cookie = await signIn(
        app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const writer = await app.request(
        '/api/tenants/example-corp/writers',
        post({ name: '試験 ライター', persona: '展示会を取材する' }, cookie),
      );
      const reviewer = await app.request(
        '/api/tenants/example-corp/reviewers',
        post(
          {
            name: '試験 レビュアー',
            viewpoint: '読者',
            instruction: '確認する',
          },
          cookie,
        ),
      );
      const material = await app.request(
        '/api/tenants/example-corp/source-materials',
        post(
          {
            kind: 'exhibition',
            title: '架空展示会2026',
            source: '試験資料',
            body: '試験用の本文',
          },
          cookie,
        ),
      );
      const channel = await app.request(
        '/api/tenants/example-corp/delivery-channels',
        post({ name: '展示会配信', readerDescription: '展示会読者' }, cookie),
      );
      seriesFixture.setupSucceeded = [
        writer,
        reviewer,
        material,
        channel,
      ].every((response) => response.status >= 200 && response.status < 300);
      const series = await app.request(
        '/api/tenants/example-corp/series',
        post(
          {
            writerId: ((await writer.json()) as { id: string }).id,
            title: '展示会レポート',
            purpose: '価値を伝える',
            articleCount: 1,
            deliveryChannelIds: [((await channel.json()) as { id: string }).id],
          },
          cookie,
        ),
      );
      seriesFixture.seriesStatus = series.status;
      seriesFixture.snapshot = await captureDatabaseSnapshot(
        dependencies.database,
      );
    },
  ]),
);

describe('scheduled work with web operation menus disabled', () => {
  it('resolves the scheduler run and still processes the series plan', async () => {
    const { dependencies, clock, languageModel } = await createTestingApp({
      reviewSeverities: [2],
      webOperationMenusEnabled: false,
      databaseSnapshot: seriesFixture.snapshot,
    });
    expect(seriesFixture.setupSucceeded).toBe(true);
    expect(seriesFixture.seriesStatus).toBe(201);
    clock.advance(15);
    await expect(runScheduledTasks(dependencies)).resolves.toBeUndefined();
    expect(
      languageModel.requests.map(
        (request) => (request as { schemaName: string }).schemaName,
      ),
    ).toContain('seriesPlan');
  });
});
