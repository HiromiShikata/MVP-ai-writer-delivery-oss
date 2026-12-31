import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const rowCount = 500;
const roleName = '記事担当';
const timeBudgetMs = 10_000;
const openingBudgetMs = 2_000;

const userCsv = () =>
  [
    'email,role,delivery_channels',
    ...Array.from(
      { length: rowCount },
      (_, index) => `member-${index}@example.test,${roleName},`,
    ),
  ].join('\n');

const startTenant = async () => {
  const context = await createTestingApp();
  context.dependencies.secrets.CSV_BULK_IMPORT_ENABLED = 'true';
  const cookie = await signIn(
    context.app,
    initialAccounts.owner.email,
    initialAccounts.owner.password,
  );
  const role = await context.app.request(
    '/api/tenants/example-corp/roles',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: roleName, permissions: [] }),
    },
  );
  if (role.status !== 200 && role.status !== 201)
    throw new Error(`role creation failed: ${role.status}`);
  return { context, cookie };
};

const importUsers = (
  context: Awaited<ReturnType<typeof createTestingApp>>,
  cookie: string,
  csvText: string,
) =>
  context.app.request('/api/tenants/example-corp/users/csv-import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ csvText, commit: true }),
  });

const invitationToken = (
  context: Awaited<ReturnType<typeof createTestingApp>>,
  email: string,
) => {
  const mail = context.mailSender.sent.find((sent) => sent.to === email);
  return mail?.text.match(/\/invitations\/([^\s]+)/)?.[1];
};

describe('CSV user registration at the 500-row limit', () => {
  it(
    'registers 500 new users in one commit within the request time budget',
    async () => {
      const { context, cookie } = await startTenant();
      const started = Date.now();
      const response = await importUsers(context, cookie, userCsv());
      const elapsed = Date.now() - started;

      expect(response.status).toBe(200);
      expect(
        context.mailSender.sent.filter((sent) =>
          sent.to.startsWith('member-'),
        ),
      ).toHaveLength(rowCount);
      expect(elapsed).toBeLessThan(timeBudgetMs);
    },
    120_000,
  );

  it(
    'stores each CSV invitation token with the same hash as the other invitations',
    async () => {
      const { context, cookie } = await startTenant();
      const response = await importUsers(
        context,
        cookie,
        ['email,role,delivery_channels', `member-hash@example.test,${roleName},`].join(
          '\n',
        ),
      );
      expect(response.status).toBe(200);
      const rows = await context.dependencies.database
        .prepare('SELECT token_hash FROM invitations WHERE email=?')
        .bind('member-hash@example.test')
        .all();
      const hashes = (rows.results as { token_hash: string }[]).map(
        (row) => row.token_hash,
      );
      expect(hashes).toHaveLength(1);
      expect(hashes[0].startsWith('sha256:')).toBe(true);
    },
    60_000,
  );

  it(
    'opens an invitation while 500 are pending within the opening time budget',
    async () => {
      const { context, cookie } = await startTenant();
      const response = await importUsers(context, cookie, userCsv());
      expect(response.status).toBe(200);
      const token = invitationToken(
        context,
        `member-${rowCount - 1}@example.test`,
      );
      expect(token).toBeDefined();

      const started = Date.now();
      const opened = await context.app.request(`/api/invitations/${token}`);
      const elapsed = Date.now() - started;

      expect(opened.status).toBe(200);
      expect(elapsed).toBeLessThan(openingBudgetMs);
    },
    120_000,
  );
});
