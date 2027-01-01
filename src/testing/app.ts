import { readFile } from 'node:fs/promises';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeAll } from 'vitest';
import { bootstrapInitialAccounts } from '../adapter/repository/D1InitialAccountBootstrap';
import { createApp, type AppDependencies } from '../createApp';
import type { AttemptLimiters } from '../appDependencies';
import {
  FakeClock,
  FakeLanguageModel,
  FakeMailSender,
  RecordingHttpClient,
} from './fakes';
import { createSqliteD1Database } from './sqliteD1';

export type DatabaseSnapshot = ReadonlyArray<{
  readonly table: string;
  readonly rows: ReadonlyArray<Readonly<Record<string, unknown>>>;
}>;

export const testTotpEncryptionKey = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => 200 - index)),
);

export const initialAccounts = {
  superAdmin: {
    email: 'superadmin@example.test',
    name: '試験 管理者',
    password: 'FixtureSuperAdminPassword2026!',
  },
  tenant: { name: '架空制作株式会社', slug: 'example-corp' },
  owner: {
    email: 'owner@example.test',
    name: '試験 所有者',
    password: 'FixtureOwnerPassword2026!',
  },
};

let testingDatabaseInitialized = false;

async function getDatabaseTableNames(database: D1Database) {
  const tables = await database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all<{ name: string }>();
  return tables.results.map(({ name }) => name);
}

export async function captureDatabaseSnapshot(
  database: D1Database,
): Promise<DatabaseSnapshot> {
  const tableNames = await getDatabaseTableNames(database);
  const results = await database.batch<Readonly<Record<string, unknown>>>(
    tableNames.map((table) => database.prepare(`SELECT * FROM "${table}"`)),
  );
  return results.map((result, index) => ({
    table: tableNames[index],
    rows: result.results,
  }));
}

export async function initializeTestingDatabase(database: D1Database) {
  const migrationDirectory = join(process.cwd(), 'migrations');
  let migrationNames: string[];
  try {
    migrationNames = (await readdir(migrationDirectory))
      .filter((name) => name.endsWith('.sql'))
      .sort();
  } catch {
    migrationNames = [];
  }
  const migrationStatements = [];
  for (const migrationName of migrationNames) {
    const migration = await readFile(
      join(migrationDirectory, migrationName),
      'utf8',
    );
    migrationStatements.push(
      ...migration
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean),
    );
  }
  await database.batch(
    migrationStatements.map((statement) => database.prepare(statement)),
  );
  testingDatabaseInitialized = true;
}

async function restoreDatabaseSnapshot(
  database: D1Database,
  snapshot: DatabaseSnapshot,
) {
  const tableNames = await getDatabaseTableNames(database);
  await database.batch([
    ...tableNames.map((table) => database.prepare(`DELETE FROM "${table}"`)),
    ...snapshot.flatMap(({ table, rows }) =>
      rows.map((row) => {
        const columns = Object.keys(row);
        return database
          .prepare(
            `INSERT INTO "${table}" (${columns
              .map((column) => `"${column}"`)
              .join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
          )
          .bind(...columns.map((column) => row[column]));
      }),
    ),
  ]);
}

let testingDatabase: D1Database | undefined;
let testingBaseSnapshot: DatabaseSnapshot | undefined;

async function getTestingDatabase(): Promise<D1Database> {
  testingDatabase ??= createSqliteD1Database();
  return testingDatabase;
}

async function seedTestingBaseState(
  database: D1Database,
): Promise<DatabaseSnapshot> {
  const tableNames = await getDatabaseTableNames(database);
  await database.batch(
    tableNames.map((table) => database.prepare(`DELETE FROM "${table}"`)),
  );
  await bootstrapInitialAccounts(database, initialAccounts, new FakeClock());
  return captureDatabaseSnapshot(database);
}

beforeAll(async () => {
  await getTestingDatabase();
});
beforeAll(async () => {
  const database = await getTestingDatabase();
  if (!testingDatabaseInitialized) await initializeTestingDatabase(database);
});
beforeAll(async () => {
  testingBaseSnapshot ??= await seedTestingBaseState(
    await getTestingDatabase(),
  );
});

function withStatementLog(database: D1Database, log: string[]): D1Database {
  return new Proxy(database, {
    get(target, property) {
      if (property === 'prepare')
        return (sql: string) => {
          log.push(sql);
          return target.prepare(sql);
        };
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export async function createTestingApp(
  options: {
    reviewSeverities?: number[] | number[][];
    httpResponses?: Response[];
    articleDeliveryEnabled?: boolean;
    selfSignupEnabled?: boolean;
    accountSecurityEnabled?: boolean;
    totpEncryptionKey?: string | null;
    databaseSnapshot?: DatabaseSnapshot;
    attemptLimiters?: AttemptLimiters;
    attemptLimitsDisabled?: boolean;
    statementLog?: string[];
  } = {},
): Promise<{
  app: ReturnType<typeof createApp>;
  dependencies: AppDependencies;
  clock: FakeClock;
  languageModel: FakeLanguageModel;
  mailSender: FakeMailSender;
  httpClient: RecordingHttpClient;
}> {
  const database = options.statementLog
    ? withStatementLog(await getTestingDatabase(), options.statementLog)
    : await getTestingDatabase();
  if (!testingDatabaseInitialized) await initializeTestingDatabase(database);
  testingBaseSnapshot ??= await seedTestingBaseState(database);
  await restoreDatabaseSnapshot(
    database,
    options.databaseSnapshot ?? testingBaseSnapshot,
  );
  const clock = new FakeClock();
  const reviewScripts = options.reviewSeverities ?? [1];
  const reviewOutputs = Array.isArray(reviewScripts[0])
    ? (reviewScripts as number[][]).map((severities) => ({
        lineComments: severities.map((severity, index) => ({
          lineNumber: index + 1,
          severity,
          comment: '確認',
          suggestion: '修正',
        })),
      }))
    : [
        {
          lineComments: (reviewScripts as number[]).map((severity, index) => ({
            lineNumber: index + 1,
            severity,
            comment: '確認',
            suggestion: '修正',
          })),
        },
      ];
  const languageModel = new FakeLanguageModel({
    styleGuide: { items: [] },
    seriesPlan: { episodes: [{ sequence: 1, aim: '展示会の価値を伝える' }] },
    article: {
      title: 'Example Event 2026',
      body: '一行目\n二行目',
      lineEvidences: [],
    },
    review: reviewOutputs,
  });
  const mailSender = new FakeMailSender();
  const httpClient = new RecordingHttpClient(options.httpResponses);
  const dependencies = {
    database,
    languageModel,
    mailSender,
    clock,
    httpClient: httpClient.fetch,
    appBaseUrl: 'https://writer.example.test',
    secrets: {
      DELIVERY_TEST_SECRET: JSON.stringify({
        host: 'delivery.example.test',
        token: 'delivery-secret',
      }),
      OPENAI_API_KEY: 'must-not-leak',
    },
    articleDeliveryEnabled: options.articleDeliveryEnabled ?? true,
    selfSignupEnabled: options.selfSignupEnabled ?? false,
    accountSecurityEnabled: options.accountSecurityEnabled ?? false,
    attemptLimiters: options.attemptLimiters,
    attemptLimitsDisabled:
      options.attemptLimitsDisabled ?? options.attemptLimiters === undefined,
    totpEncryptionKey:
      options.totpEncryptionKey === undefined
        ? testTotpEncryptionKey
        : options.totpEncryptionKey,
  } as AppDependencies;
  return {
    app: createApp(dependencies),
    dependencies,
    clock,
    languageModel,
    mailSender,
    httpClient,
  };
}

export async function signIn(
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
): Promise<string> {
  const response = await app.request('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (response.status !== 200)
    throw new Error(`signIn failed: ${response.status}`);
  const cookie = response.headers.get('set-cookie');
  if (!cookie) throw new Error('signIn did not return a cookie');
  return cookie.split(';', 1)[0];
}
