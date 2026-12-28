import { describe, expect, it } from 'vitest';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  initialAccounts,
  signIn,
} from './app';

const tenantSlug = 'example-corp';

async function createWriter(
  app: Awaited<ReturnType<typeof createTestingApp>>['app'],
  cookie: string,
  name: string,
) {
  return app.request(`/api/tenants/${tenantSlug}/writers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name, persona: '展示会を取材する' }),
  });
}

describe('createTestingApp', () => {
  it('resets data and creates fresh fakes for each app', async () => {
    const first = await createTestingApp();
    const firstCookie = await signIn(
      first.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const createdWriter = await createWriter(
      first.app,
      firstCookie,
      '一時ライター',
    );
    expect(createdWriter.status).toBe(201);

    const second = await createTestingApp();
    const secondCookie = await signIn(
      second.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const writers = await second.app.request(
      `/api/tenants/${tenantSlug}/writers`,
      {
        headers: { Cookie: secondCookie },
      },
    );
    expect(writers.status).toBe(200);
    expect((await writers.json()).items).toEqual([]);
    expect(second.clock).not.toBe(first.clock);
    expect(second.languageModel).not.toBe(first.languageModel);
    expect(second.mailSender).not.toBe(first.mailSender);
    expect(second.httpClient).not.toBe(first.httpClient);
  });

  it('restores a captured database with its session and removes later rows', async () => {
    const seeded = await createTestingApp();
    const cookie = await signIn(
      seeded.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const beforeCapture = await createWriter(
      seeded.app,
      cookie,
      '保存ライター',
    );
    expect(beforeCapture.status).toBe(201);
    const snapshot = await captureDatabaseSnapshot(
      seeded.dependencies.database,
    );

    const afterCapture = await createWriter(seeded.app, cookie, '破棄ライター');
    expect(afterCapture.status).toBe(201);

    const restored = await createTestingApp({ databaseSnapshot: snapshot });
    const writers = await restored.app.request(
      `/api/tenants/${tenantSlug}/writers`,
      { headers: { Cookie: cookie } },
    );
    expect(writers.status).toBe(200);
    expect(
      (await writers.json()).items.map(
        (writer: { name: string }) => writer.name,
      ),
    ).toEqual(['保存ライター']);
    expect(restored.mailSender.sent).toEqual([]);
  });
});
