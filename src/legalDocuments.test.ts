import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

const requestJson = (
  app: ReturnType<typeof import('./createApp').createApp>,
  path: string,
  method: 'GET' | 'POST',
  cookie?: string,
) =>
  app.request(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(method === 'POST' ? { body: '{}' } : {}),
  });

const seedDocument = async (
  database: D1Database,
  values: {
    id: string;
    kind: string;
    version: number;
    body: string;
    effectiveFrom: string;
  },
) => {
  await database
    .prepare(
      'INSERT INTO LegalDocument (id, kind, version, body, effective_from) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(
      values.id,
      values.kind,
      values.version,
      values.body,
      values.effectiveFrom,
    )
    .run();
};

const allDocuments = [
  ['terms-v1', 'terms_of_service', 'Terms body'],
  ['privacy-v2', 'privacy_policy', 'Privacy body'],
  ['specified-v3', 'specified_commercial_transactions', 'Specified body'],
] as const;

describe('legal document routes', () => {
  it('returns the self-sign-up setting when it is disabled without login', async () => {
    const context = await createTestingApp();

    const response = await requestJson(
      context.app,
      '/api/public-settings',
      'GET',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      selfSignupEnabled: false,
    });
  });

  it('returns the self-sign-up setting when enabled even if article delivery is disabled', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: false,
      selfSignupEnabled: true,
    });

    const response = await requestJson(
      context.app,
      '/api/public-settings',
      'GET',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      selfSignupEnabled: true,
    });
  });

  it('returns account security in public settings only when enabled', async () => {
    const disabled = await createTestingApp({
      selfSignupEnabled: true,
      accountSecurityEnabled: false,
    });
    const disabledResponse = await requestJson(
      disabled.app,
      '/api/public-settings',
      'GET',
    );
    expect(await disabledResponse.json()).toEqual({ selfSignupEnabled: true });

    const enabled = await createTestingApp({
      selfSignupEnabled: false,
      accountSecurityEnabled: true,
    });
    const enabledResponse = await requestJson(
      enabled.app,
      '/api/public-settings',
      'GET',
    );
    expect(await enabledResponse.json()).toEqual({
      selfSignupEnabled: false,
      accountSecurityEnabled: true,
    });
  });

  it.each(['terms_of_service', 'unknown-kind'])(
    'returns 404 for GET %s when self-signup is disabled',
    async (kind) => {
      const context = await createTestingApp({ selfSignupEnabled: false });

      const response = await requestJson(
        context.app,
        `/api/legal-documents/${kind}`,
        'GET',
      );

      expect(response.status).toBe(404);
    },
  );

  it('returns the current version for a known kind when self-signup is enabled', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocument(context.dependencies.database, {
      id: 'terms-v1',
      kind: 'terms_of_service',
      version: 1,
      body: 'Old terms',
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    });
    await seedDocument(context.dependencies.database, {
      id: 'terms-v2',
      kind: 'terms_of_service',
      version: 2,
      body: 'Current terms',
      effectiveFrom: '2026-12-24T00:00:00.000Z',
    });
    await seedDocument(context.dependencies.database, {
      id: 'terms-v3',
      kind: 'terms_of_service',
      version: 3,
      body: 'Future terms',
      effectiveFrom: '2027-01-01T00:00:00.000Z',
    });

    const response = await requestJson(
      context.app,
      '/api/legal-documents/terms_of_service',
      'GET',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      kind: 'terms_of_service',
      document: {
        version: 2,
        body: 'Current terms',
        effectiveFrom: '2026-12-24T00:00:00.000Z',
      },
    });
  });

  it('returns a null document when no current document is published', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });

    const response = await requestJson(
      context.app,
      '/api/legal-documents/privacy_policy',
      'GET',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      kind: 'privacy_policy',
      document: null,
    });
  });

  it('requires a session for POST consent', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });

    const response = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
    );

    expect(response.status).toBe(401);
  });

  it('returns missing kinds and writes no rows when consent cannot cover every kind', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    await seedDocument(context.dependencies.database, {
      id: 'terms-v1',
      kind: 'terms_of_service',
      version: 1,
      body: 'Terms body',
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );

    const response = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
      cookie,
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      missingKinds: ['privacy_policy', 'specified_commercial_transactions'],
    });
    const rows = await context.dependencies.database
      .prepare('SELECT * FROM UserLegalDocument')
      .all();
    expect(rows.results).toEqual([]);
  });

  it('records three consents for the current documents', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    for (const [id, kind, body] of allDocuments) {
      await seedDocument(context.dependencies.database, {
        id,
        kind,
        version: 1,
        body,
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      });
    }
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );

    const response = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
      cookie,
    );
    const responseBody = (await response.json()) as {
      consents: Array<Record<string, string>>;
    };

    expect(response.status).toBe(201);
    expect(responseBody.consents).toHaveLength(3);
    expect(
      responseBody.consents.map(({ legalDocumentId }) => legalDocumentId),
    ).toEqual(['terms-v1', 'privacy-v2', 'specified-v3']);
    expect(
      responseBody.consents.every(
        ({ userId, consentedAt, id }) =>
          userId.length > 0 &&
          id.length > 0 &&
          consentedAt === '2026-12-24T00:00:00.000Z',
      ),
    ).toBe(true);
    const rows = await context.dependencies.database
      .prepare(
        'SELECT user_id, legal_document_id, consented_at FROM UserLegalDocument ORDER BY legal_document_id',
      )
      .all<{
        user_id: string;
        legal_document_id: string;
        consented_at: string;
      }>();
    expect(rows.results).toHaveLength(3);
    expect(
      rows.results.map(({ legal_document_id }) => legal_document_id),
    ).toEqual(['privacy-v2', 'specified-v3', 'terms-v1']);
    expect(
      rows.results.every(
        ({ consented_at }) => consented_at === '2026-12-24T00:00:00.000Z',
      ),
    ).toBe(true);
  });

  it('returns the same consents without adding rows when posted twice', async () => {
    const context = await createTestingApp({ selfSignupEnabled: true });
    for (const [id, kind, body] of allDocuments) {
      await seedDocument(context.dependencies.database, {
        id,
        kind,
        version: 1,
        body,
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      });
    }
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );

    const firstResponse = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
      cookie,
    );
    const secondResponse = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
      cookie,
    );
    const firstBody = (await firstResponse.json()) as {
      consents: Array<Record<string, string>>;
    };
    const secondBody = (await secondResponse.json()) as {
      consents: Array<Record<string, string>>;
    };

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(201);
    expect(secondBody.consents).toEqual(firstBody.consents);
    const rows = await context.dependencies.database
      .prepare('SELECT * FROM UserLegalDocument')
      .all();
    expect(rows.results).toHaveLength(3);
    expect(
      rows.results.every(
        (row) => row.user_id === firstBody.consents[0]?.userId,
      ),
    ).toBe(true);
  });

  it('serves self-sign-up legal routes when article delivery is disabled', async () => {
    const context = await createTestingApp({
      articleDeliveryEnabled: false,
      selfSignupEnabled: true,
    });
    await seedDocument(context.dependencies.database, {
      id: 'terms-v1',
      kind: 'terms_of_service',
      version: 1,
      body: 'Terms body',
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    });
    for (const [id, kind, body] of allDocuments.slice(1)) {
      await seedDocument(context.dependencies.database, {
        id,
        kind,
        version: 1,
        body,
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      });
    }
    const getResponse = await requestJson(
      context.app,
      '/api/legal-documents/terms_of_service',
      'GET',
    );
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const postResponse = await requestJson(
      context.app,
      '/api/legal-consents',
      'POST',
      cookie,
    );

    expect(getResponse.status).toBe(200);
    expect(await getResponse.json()).toEqual({
      kind: 'terms_of_service',
      document: {
        version: 1,
        body: 'Terms body',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      },
    });
    expect(postResponse.status).toBe(201);
  });
});
