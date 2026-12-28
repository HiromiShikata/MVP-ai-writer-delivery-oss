import { describe, expect, it, vi } from 'vitest';
import {
  runScheduledTasks,
  runScheduledTasksAndNotifyErrors,
} from './runScheduledTasks';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const post = (body: unknown, cookie?: string) => ({
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...(cookie ? { Cookie: cookie } : {}),
  },
  body: JSON.stringify(body),
});

describe('scheduled work', () => {
  it('creates pending work through the API before the scheduler calls each model schema', async () => {
    const { app, dependencies, clock, languageModel } = await createTestingApp({
      reviewSeverities: [2],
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
        { name: '試験 レビュアー', viewpoint: '読者', instruction: '確認する' },
        cookie,
      ),
    );
    const material = await app.request(
      '/api/tenants/example-corp/source-materials',
      post(
        {
          kind: 'exhibition',
          title: 'Example Event 2026',
          source: '試験資料',
          body: 'Example article body',
        },
        cookie,
      ),
    );
    const channel = await app.request(
      '/api/tenants/example-corp/delivery-channels',
      post({ name: '展示会配信', readerDescription: '展示会読者' }, cookie),
    );
    expect(
      [writer, reviewer, material, channel].every(
        (response) => response.status >= 200 && response.status < 300,
      ),
    ).toBe(true);
    const series = await app.request(
      '/api/tenants/example-corp/series',
      post(
        {
          writerId: (await writer.json()).id,
          title: '展示会レポート',
          purpose: '価値を伝える',
          articleCount: 1,
          deliveryChannelIds: [(await channel.json()).id],
        },
        cookie,
      ),
    );
    expect(series.status).toBe(201);
    clock.advance(15);
    await runScheduledTasks(dependencies);
    expect(
      languageModel.requests.map(
        (request) => (request as { schemaName: string }).schemaName,
      ),
    ).toContain('seriesPlan');
    expect(clock.now().toISOString()).toBe('2026-12-24T00:15:00.000Z');
  });

  it('records a scheduler failure, sends no immediate mail, and rethrows the same error', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let failureHits = 0;
    let failed = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (
              !failed &&
              arguments_[0] ===
                'SELECT * FROM series WHERE plan_status="approved"'
            ) {
              failed = true;
              failureHits += 1;
              throw new Error('database unavailable');
            }
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });

    await expect(
      runScheduledTasksAndNotifyErrors({
        ...context.dependencies,
        database,
        operatorNotificationEmail: 'ops@example.com',
      }),
    ).rejects.toThrow('database unavailable');
    expect(failureHits).toBeGreaterThan(0);
    const reports = await context.dependencies.database
      .prepare(
        'SELECT source,summary,detail,occurred_at FROM operator_error_reports',
      )
      .all<{
        source: string;
        summary: string;
        detail: string;
        occurred_at: string;
      }>();
    expect(reports.results).toHaveLength(1);
    expect(reports.results[0]).toEqual(
      expect.objectContaining({
        source: 'scheduled-task',
        detail: expect.stringContaining('database unavailable'),
      }),
    );
    expect(reports.results[0]?.occurred_at).toMatch(
      /^2026-12-24T00:00:00\.000Z$/,
    );
    expect(context.mailSender.sent).toHaveLength(0);
  });

  it('rethrows the scheduler error when recording that failure also fails', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let schedulerFailed = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (
              arguments_[0] ===
              'SELECT * FROM series WHERE plan_status="approved"'
            ) {
              schedulerFailed = true;
              throw new Error('original scheduler failure');
            }
            if (
              schedulerFailed &&
              arguments_[0].startsWith('INSERT INTO operator_error_reports')
            )
              throw new Error('report database unavailable');
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      await expect(
        runScheduledTasksAndNotifyErrors({
          ...context.dependencies,
          database,
          operatorNotificationEmail: 'ops@example.com',
        }),
      ).rejects.toThrow('original scheduler failure');
      expect(consoleError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'report database unavailable' }),
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('resolves when the midnight digest job query fails after a successful run', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (
              arguments_[0].includes('FROM llm_jobs') &&
              arguments_[0].startsWith('SELECT COUNT(*)')
            )
              throw new Error('digest jobs query unavailable');
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      await expect(
        runScheduledTasksAndNotifyErrors({
          ...context.dependencies,
          database,
          operatorNotificationEmail: 'ops@example.com',
        }),
      ).resolves.toBeUndefined();
      expect(consoleError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'digest jobs query unavailable' }),
      );
      expect(context.mailSender.sent).toHaveLength(0);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('resolves when midnight retention cleanup fails', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (arguments_[0].startsWith('DELETE FROM operator_error_reports'))
              throw new Error('retention cleanup unavailable');
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      await expect(
        runScheduledTasksAndNotifyErrors({
          ...context.dependencies,
          database,
          operatorNotificationEmail: 'ops@example.com',
        }),
      ).resolves.toBeUndefined();
      expect(consoleError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'retention cleanup unavailable' }),
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('does not notify after a successful run outside the daily digest time', async () => {
    const context = await createTestingApp();
    context.clock.advance(1);

    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.mailSender.sent).toHaveLength(0);
  });

  it('sends one daily digest for failed jobs updated during the previous UTC day', async () => {
    const context = await createTestingApp();
    await context.dependencies.database.batch([
      context.dependencies.database
        .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(
          'job-failed-yesterday-one',
          'failed-yesterday-one',
          'article',
          'article-one',
          'failed',
          1,
          null,
          'failure',
          '2026-12-23T01:00:00.000Z',
          '2026-12-23T10:00:00.000Z',
        ),
      context.dependencies.database
        .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(
          'job-failed-yesterday-two',
          'failed-yesterday-two',
          'review',
          'article-two',
          'failed',
          1,
          null,
          'failure',
          '2026-12-23T02:00:00.000Z',
          '2026-12-23T23:59:59.000Z',
        ),
      context.dependencies.database
        .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(
          'job-failed-earlier',
          'failed-earlier',
          'article',
          'article-three',
          'failed',
          1,
          null,
          'failure',
          '2026-12-22T01:00:00.000Z',
          '2026-12-22T10:00:00.000Z',
        ),
    ]);
    await context.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'scheduled-error-yesterday-one',
        'scheduled-task',
        'Scheduled task failed',
        'failure',
        '2026-12-23T12:00:00.000Z',
      )
      .run();
    await context.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'http-error-yesterday-one',
        'http-request',
        'HTTP request failed',
        'failure',
        '2026-12-23T13:00:00.000Z',
      )
      .run();

    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.mailSender.sent).toHaveLength(1);
    const digestText = context.mailSender.sent[0]?.text ?? '';
    const digestLines = digestText.split('\n');
    expect(digestText).toContain('daily-digest');
    expect(digestLines).toContain('Failed llm_jobs: 2');
    expect(digestLines).toContain('Scheduled task failures: 1');
    expect(digestLines).toContain('HTTP request failures: 1');
    expect(digestLines).toContain('Total failures: 4');
  });

  it('sends the midnight digest based on the clock read before scheduled work advances it', async () => {
    const context = await createTestingApp();
    await context.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'scheduled-error-before-run',
        'scheduled-task',
        'Scheduled task failed',
        'failure',
        '2026-12-23T12:00:00.000Z',
      )
      .run();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let advanced = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (!advanced) {
              advanced = true;
              context.clock.advance(1.5);
            }
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });

    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      database,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.clock.now().toISOString()).toBe('2026-12-24T00:01:30.000Z');
    expect(context.mailSender.sent).toHaveLength(1);
    const digestLines = (context.mailSender.sent[0]?.text ?? '').split('\n');
    expect(digestLines).toContain('daily-digest');
    expect(digestLines).toContain('Failed llm_jobs: 0');
    expect(digestLines).toContain('Scheduled task failures: 1');
    expect(digestLines).toContain('HTTP request failures: 0');
    expect(digestLines).toContain('Total failures: 1');
  });

  it('sends the midnight digest for the scheduled 00:00 tick even when it starts late', async () => {
    const context = await createTestingApp();
    await context.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'scheduled-error-late-tick',
        'scheduled-task',
        'Scheduled task failed',
        'failure',
        '2026-12-23T12:00:00.000Z',
      )
      .run();
    context.clock.advance(1.5);

    await runScheduledTasksAndNotifyErrors(
      {
        ...context.dependencies,
        operatorNotificationEmail: 'ops@example.com',
      },
      new Date('2026-12-24T00:00:00.000Z'),
    );

    expect(context.mailSender.sent).toHaveLength(1);
    const digestLines = (context.mailSender.sent[0]?.text ?? '').split('\n');
    expect(digestLines).toContain('Scheduled task failures: 1');
    expect(digestLines).toContain('Total failures: 1');
  });

  it('does not send the digest when the clock reaches midnight only during scheduled work', async () => {
    const context = await createTestingApp();
    context.clock.advance(1);
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let advanced = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (!advanced) {
              advanced = true;
              context.clock.advance(-1);
            }
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });

    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      database,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.clock.now().toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(context.mailSender.sent).toHaveLength(0);
  });

  it('records a midnight scheduler failure, sends no digest, and rethrows the failure', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let failed = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (
              !failed &&
              arguments_[0] ===
                'SELECT * FROM series WHERE plan_status="approved"'
            ) {
              failed = true;
              throw new Error('scheduled database unavailable');
            }
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });

    await expect(
      runScheduledTasksAndNotifyErrors({
        ...context.dependencies,
        database,
        operatorNotificationEmail: 'ops@example.com',
      }),
    ).rejects.toThrow('scheduled database unavailable');

    expect(context.mailSender.sent).toHaveLength(0);
    const reports = await context.dependencies.database
      .prepare('SELECT source,detail FROM operator_error_reports')
      .all<{ source: string; detail: string }>();
    expect(reports.results).toEqual([
      expect.objectContaining({
        source: 'scheduled-task',
        detail: expect.stringContaining('scheduled database unavailable'),
      }),
    ]);
  });

  it('sends the previous UTC day scheduler failure in the midnight digest', async () => {
    const context = await createTestingApp();
    await context.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'scheduled-error-previous-day',
        'scheduled-task',
        'Scheduled task failed',
        'previous day failure',
        '2026-12-23T23:30:00.000Z',
      )
      .run();

    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.mailSender.sent).toHaveLength(1);
    expect(context.mailSender.sent[0]?.to).toBe('ops@example.com');
    const digestLines = (context.mailSender.sent[0]?.text ?? '').split('\n');
    expect(digestLines).toContain('daily-digest');
    expect(digestLines).toContain('Failed llm_jobs: 0');
    expect(digestLines).toContain('Scheduled task failures: 1');
    expect(digestLines).toContain('HTTP request failures: 0');
    expect(digestLines).toContain('Total failures: 1');
  });

  it('sends a midnight scheduler failure in the next day digest', async () => {
    const context = await createTestingApp();
    const originalPrepare = context.dependencies.database.prepare.bind(
      context.dependencies.database,
    );
    let failed = false;
    const database = new Proxy(context.dependencies.database, {
      get(target, property, receiver) {
        if (property === 'prepare')
          return (...arguments_: Parameters<D1Database['prepare']>) => {
            if (
              !failed &&
              arguments_[0] ===
                'SELECT * FROM series WHERE plan_status="approved"'
            ) {
              failed = true;
              throw new Error('scheduled database unavailable');
            }
            return originalPrepare(...arguments_);
          };
        return Reflect.get(target, property, receiver);
      },
    });

    await expect(
      runScheduledTasksAndNotifyErrors({
        ...context.dependencies,
        database,
        operatorNotificationEmail: 'ops@example.com',
      }),
    ).rejects.toThrow('scheduled database unavailable');
    expect(context.mailSender.sent).toHaveLength(0);

    context.clock.advance(24 * 60);
    await runScheduledTasksAndNotifyErrors({
      ...context.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    expect(context.mailSender.sent).toHaveLength(1);
    const digestLines = (context.mailSender.sent[0]?.text ?? '').split('\n');
    expect(digestLines).toContain('daily-digest');
    expect(digestLines).toContain('Failed llm_jobs: 0');
    expect(digestLines).toContain('Scheduled task failures: 1');
    expect(digestLines).toContain('HTTP request failures: 0');
    expect(digestLines).toContain('Total failures: 1');
  });

  it('does not send a daily digest when there are no matching failures or when the time is 00:01', async () => {
    const cases = [
      { name: 'no matching failures', advanceMinutes: 0, seed: false },
      { name: 'one minute after midnight', advanceMinutes: 1, seed: true },
    ];
    for (const testCase of cases) {
      const context = await createTestingApp();
      if (testCase.seed)
        await context.dependencies.database
          .prepare('INSERT INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
          .bind(
            `job-${testCase.name}`,
            `job-key-${testCase.name}`,
            'article',
            'article-four',
            'failed',
            1,
            null,
            'failure',
            '2026-12-23T01:00:00.000Z',
            '2026-12-23T01:00:00.000Z',
          )
          .run();
      context.clock.advance(testCase.advanceMinutes);

      await runScheduledTasksAndNotifyErrors({
        ...context.dependencies,
        operatorNotificationEmail: 'ops@example.com',
      });

      expect(context.mailSender.sent, testCase.name).toHaveLength(0);
    }
  });

  it('deletes operator error reports older than 30 days only at midnight', async () => {
    const midnightContext = await createTestingApp();
    await midnightContext.dependencies.database.batch([
      midnightContext.dependencies.database
        .prepare(
          'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
        )
        .bind(
          'http-error-31-days-old',
          'http-request',
          'HTTP request failed',
          'failure',
          '2026-11-23T00:00:00.000Z',
        ),
      midnightContext.dependencies.database
        .prepare(
          'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
        )
        .bind(
          'http-error-29-days-old',
          'http-request',
          'HTTP request failed',
          'failure',
          '2026-11-25T00:00:00.000Z',
        ),
    ]);

    await runScheduledTasksAndNotifyErrors({
      ...midnightContext.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    const midnightReports = await midnightContext.dependencies.database
      .prepare('SELECT id FROM operator_error_reports ORDER BY id')
      .all<{ id: string }>();
    expect(midnightReports.results).toEqual([{ id: 'http-error-29-days-old' }]);

    const oneMinuteContext = await createTestingApp();
    await oneMinuteContext.dependencies.database
      .prepare(
        'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
      )
      .bind(
        'http-error-31-days-old-at-00-01',
        'http-request',
        'HTTP request failed',
        'failure',
        '2026-11-23T00:00:00.000Z',
      )
      .run();
    oneMinuteContext.clock.advance(1);

    await runScheduledTasksAndNotifyErrors({
      ...oneMinuteContext.dependencies,
      operatorNotificationEmail: 'ops@example.com',
    });

    const oneMinuteReports = await oneMinuteContext.dependencies.database
      .prepare('SELECT id FROM operator_error_reports')
      .all<{ id: string }>();
    expect(oneMinuteReports.results).toEqual([
      { id: 'http-error-31-days-old-at-00-01' },
    ]);
  });
});
