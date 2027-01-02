import type { D1Database } from '@cloudflare/workers-types';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createSqliteD1Database } from './sqliteD1';
import { initializeTestingDatabase } from './app';

const markers = [
  'UNIQUE constraint failed',
  'NOT NULL constraint failed',
  'FOREIGN KEY constraint failed',
  'not supported',
];

type Observation =
  | { name: string; rejected: false; value: unknown }
  | { name: string; rejected: true; markers: string[] };

const observe = async (
  database: D1Database,
  rejectionMessages: string[],
): Promise<Observation[]> => {
  const log: Observation[] = [];
  const attempt = async (name: string, run: () => Promise<unknown>) => {
    try {
      log.push({ name, rejected: false, value: await run() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      rejectionMessages.push(message);
      log.push({
        name,
        rejected: true,
        markers: markers.filter((marker) => message.includes(marker)),
      });
    }
  };
  const insertTenant = (id: string, name: string, slug: string) =>
    database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind(id, name, slug, 'active')
      .run();
  const deliveryStatement = (id: string, articleId: string) =>
    database
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status) VALUES (?,?,?,?,?)',
      )
      .bind(
        id,
        articleId,
        'channel-1',
        '2026-12-24T00:00:00.000Z',
        'scheduled',
      );

  await attempt('insert a tenant with a Japanese name', () =>
    insertTenant('t1', '架空制作株式会社', 'example-corp').then(
      (result) => result.meta.changes,
    ),
  );
  await attempt('read the Japanese name back', () =>
    database
      .prepare('SELECT name FROM tenants WHERE id=?')
      .bind('t1')
      .first<{ name: string }>(),
  );
  await attempt('reject a duplicate unique slug', () =>
    insertTenant('t2', '重複', 'example-corp'),
  );
  await attempt('reject a null in a NOT NULL column', () =>
    database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind('t3', null, 'slug-null-name', 'active')
      .run(),
  );
  await attempt('roll back a batch when a later statement fails', () =>
    database.batch([
      database
        .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
        .bind('t4', '巻き戻し前', 'slug-4', 'active'),
      database
        .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
        .bind('t5', '重複', 'example-corp', 'active'),
    ]),
  );
  await attempt('count the rows left after the rolled back batch', () =>
    database
      .prepare('SELECT COUNT(*) AS n FROM tenants WHERE id=?')
      .bind('t4')
      .first<{ n: number }>('n'),
  );
  await attempt('commit a batch whose statements all succeed', async () => {
    const results = await database.batch([
      deliveryStatement('d1', 'article-1'),
      deliveryStatement('d2', 'article-1'),
      database
        .prepare('SELECT COUNT(*) AS n FROM deliveries WHERE article_id=?')
        .bind('article-1'),
    ]);
    return results.map((result) => ({
      changes: result.meta.changes,
      rows: result.results,
    }));
  });
  await attempt('update zero rows and report meta.changes', () =>
    database
      .prepare('UPDATE deliveries SET status=? WHERE article_id=?')
      .bind('sent', 'no-such-article')
      .run()
      .then((result) => result.meta.changes),
  );
  await attempt('update two rows and report meta.changes', () =>
    database
      .prepare('UPDATE deliveries SET status=? WHERE article_id=?')
      .bind('sent', 'article-1')
      .run()
      .then((result) => result.meta.changes),
  );
  await attempt('select a stored null back', () =>
    database
      .prepare('SELECT sent_revision_id FROM deliveries WHERE id=?')
      .bind('d1')
      .first<{ sent_revision_id: string | null }>(),
  );
  await attempt('first on no row', () =>
    database
      .prepare('SELECT id FROM deliveries WHERE id=?')
      .bind('missing')
      .first(),
  );
  await attempt('select with all() returns the rows', () =>
    database
      .prepare(
        'SELECT id,status FROM deliveries WHERE article_id=? ORDER BY id',
      )
      .bind('article-1')
      .all()
      .then((result) => result.results),
  );
  await attempt('reject an undefined bind', () =>
    database
      .prepare('SELECT id FROM deliveries WHERE id=?')
      .bind(undefined)
      .first(),
  );
  await attempt('bind true and false as integers', () =>
    Promise.all([
      database.prepare('SELECT ? AS flag').bind(true).first(),
      database.prepare('SELECT ? AS flag').bind(false).first(),
    ]),
  );
  await attempt('read a double-quoted string literal', () =>
    database.prepare('SELECT "active" AS status').first(),
  );
  await attempt('reject a failing all() with a promise', () =>
    database
      .prepare('SELECT id FROM no_such_table')
      .all()
      .then(
        () => 'resolved',
        () => 'rejected',
      ),
  );
  await attempt('reject a failing first() with a promise', () =>
    database
      .prepare('SELECT id FROM deliveries WHERE id=?')
      .bind(undefined)
      .first()
      .then(
        () => 'resolved',
        () => 'rejected',
      ),
  );
  await attempt('reject a failing run() with a promise', () =>
    database
      .prepare('UPDATE no_such_table SET x=1')
      .run()
      .then(
        () => 'resolved',
        () => 'rejected',
      ),
  );
  await attempt('report changes for a WITH statement that writes', () =>
    database
      .prepare(
        'WITH target AS (SELECT id FROM deliveries WHERE article_id=?) UPDATE deliveries SET status=? WHERE id IN (SELECT id FROM target)',
      )
      .bind('article-1', 'scheduled')
      .run()
      .then((result) => result.meta.changes),
  );
  return log;
};

let miniflare: Miniflare | undefined;
let realDatabase: D1Database | undefined;

beforeAll(async () => {
  miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default {}',
      d1Databases: ['DB'],
    }),
  );
  realDatabase = await miniflare.getD1Database('DB');
});

beforeAll(async () => {
  if (!realDatabase) throw new Error('Miniflare D1 was not started');
  await initializeTestingDatabase(realDatabase);
});

afterAll(async () => {
  await miniflare?.dispose();
});

it('gives the same observations as Miniflare D1 for the statements the product uses', async () => {
  if (!realDatabase) throw new Error('Miniflare D1 was not started');
  const local = createSqliteD1Database();
  await initializeTestingDatabase(local);
  const localRejectionMessages: string[] = [];
  const realRejectionMessages: string[] = [];
  const localLog = await observe(local, localRejectionMessages);
  const realLog = await observe(realDatabase, realRejectionMessages);
  expect(
    localLog.find((o) => o.name === 'insert a tenant with a Japanese name'),
  ).toEqual({
    name: 'insert a tenant with a Japanese name',
    rejected: false,
    value: 1,
  });
  expect(localLog).toEqual(
    realLog,
    JSON.stringify(
      {
        localRejectionMessages,
        realRejectionMessages,
      },
      null,
      2,
    ),
  );
});
