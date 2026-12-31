import { describe, expect, it } from 'vitest';
import { createApp } from './createApp';
import { createArticlePreparation } from './testing/articlePreparation';
import { registerPreparationHooks } from './testing/preparation';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

type App = ReturnType<typeof createApp>;

const requestJson = (
  app: App,
  path: string,
  method: string,
  body: unknown,
  cookie: string,
) =>
  app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });

const writerPath = (writerId: string) =>
  `/api/tenants/example-corp/writers/${writerId}`;

const createWriter = async (app: App, cookie: string) => {
  const response = await requestJson(
    app,
    '/api/tenants/example-corp/writers',
    'POST',
    { name: '架空制作テストライター', persona: '展示会の学びを伝える' },
    cookie,
  );
  return (await response.json()) as { id: string };
};

const readWriter = async (app: App, cookie: string, writerId: string) => {
  const response = await app.request(writerPath(writerId), {
    headers: { Cookie: cookie },
  });
  const body = (await response.json()) as {
    writer: { name: string; persona: string };
  };
  return body.writer;
};

describe.each([false, true])(
  'writer profile update with webOperationMenusEnabled=%s',
  (menusEnabled) => {
    it(`${menusEnabled ? 'updates' : 'refuses to update'} the writer name and persona`, async () => {
      const context = await createTestingApp({
        webOperationMenusEnabled: menusEnabled,
      });
      const cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const writer = await createWriter(context.app, cookie);
      const response = await requestJson(
        context.app,
        writerPath(writer.id),
        'PUT',
        { name: '架空制作更新ライター', persona: '展示会の記録を丁寧に伝える' },
        cookie,
      );
      if (!menusEnabled) {
        expect(response.status).toBe(404);
        expect(await readWriter(context.app, cookie, writer.id)).toMatchObject({
          name: '架空制作テストライター',
          persona: '展示会の学びを伝える',
        });
        return;
      }
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        id: writer.id,
        name: '架空制作更新ライター',
        persona: '展示会の記録を丁寧に伝える',
      });
      expect(await readWriter(context.app, cookie, writer.id)).toMatchObject({
        name: '架空制作更新ライター',
        persona: '展示会の記録を丁寧に伝える',
      });
    });
  },
);

describe('writer profile update validation and permission', () => {
  it.each([
    ['a blank name', { name: '   ', persona: '展示会の記録を伝える' }],
    ['an empty persona', { name: '架空制作更新ライター', persona: '' }],
    ['a missing persona', { name: '架空制作更新ライター' }],
  ])('rejects %s and keeps the stored writer', async (_label, body) => {
    const context = await createTestingApp({ webOperationMenusEnabled: true });
    const cookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const writer = await createWriter(context.app, cookie);
    const response = await requestJson(
      context.app,
      writerPath(writer.id),
      'PUT',
      body,
      cookie,
    );
    expect(response.status).toBe(400);
    expect(await readWriter(context.app, cookie, writer.id)).toMatchObject({
      name: '架空制作テストライター',
      persona: '展示会の学びを伝える',
    });
  });

  it('refuses the update to a user without the writer management permission', async () => {
    const context = await createTestingApp({ webOperationMenusEnabled: true });
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const writer = await createWriter(context.app, ownerCookie);
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験ライター閲覧のみ', permissions: ['seriesArticleView'] },
      ownerCookie,
    );
    const invitation = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'writer-viewer@example.test',
        roleId: ((await role.json()) as { id: string }).id,
        deliveryChannelIds: [],
      },
      ownerCookie,
    );
    const invitationUrl = (
      (await invitation.json()) as { invitationUrl: string }
    ).invitationUrl;
    const token = new URL(invitationUrl).pathname.split('/').at(-1) as string;
    const accepted = await requestJson(
      context.app,
      `/api/invitations/${token}/acceptance`,
      'POST',
      { name: '試験 閲覧のみ', password: 'FixtureViewerPassword2026!' },
      '',
    );
    const viewerCookie =
      accepted.headers.get('set-cookie')?.split(';', 1)[0] ?? '';
    const response = await requestJson(
      context.app,
      writerPath(writer.id),
      'PUT',
      { name: '架空制作更新ライター', persona: '展示会の記録を丁寧に伝える' },
      viewerCookie,
    );
    expect(response.status).toBe(403);
    expect(await readWriter(context.app, ownerCookie, writer.id)).toMatchObject(
      { name: '架空制作テストライター' },
    );
  });
});

describe.each([false, true])(
  'article detail writer and style guide with webOperationMenusEnabled=%s',
  (menusEnabled) => {
    const articleSetup = createArticlePreparation(
      { webOperationMenusEnabled: menusEnabled },
      { readerDescription: '架空の読者説明' },
    );
    registerPreparationHooks(articleSetup.preparation);

    it(`${menusEnabled ? 'answers' : 'omits'} the writer and the style guide used by the article`, async () => {
      const prepared = articleSetup.prepared();
      const database = prepared.context.dependencies.database;
      const writerRow = await database
        .prepare('SELECT writer_id FROM articles WHERE id=?')
        .bind(prepared.articleId)
        .first<{ writer_id: string }>();
      const writerId = String(writerRow?.writer_id);
      const items = JSON.stringify([
        {
          aspect: '語調',
          policy: '敬体で書く',
          quote: '展示会を取材しました。',
        },
      ]);
      await database
        .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
        .bind('guide-confirmed', writerId, 1, items, 'confirmed')
        .run();
      await database
        .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
        .bind('guide-newer-draft', writerId, 2, '[]', 'draft')
        .run();
      const response = await prepared.context.app.request(
        `/api/tenants/example-corp/articles/${prepared.articleId}`,
        { headers: { Cookie: prepared.cookie } },
      );
      const body = (await response.json()) as Record<string, unknown> & {
        deliveryChannels: Array<{ readerDescription: string }>;
      };
      expect(response.status).toBe(200);
      if (!menusEnabled) {
        expect(body).not.toHaveProperty('writer');
        expect(body).not.toHaveProperty('styleGuide');
        return;
      }
      expect(body.writer).toMatchObject({
        id: writerId,
        name: '試験 ライター',
        persona: '展示会を取材する',
      });
      expect(body.styleGuide).toEqual({
        version: 1,
        status: 'confirmed',
        items: [
          {
            aspect: '語調',
            policy: '敬体で書く',
            quote: '展示会を取材しました。',
          },
        ],
      });
      expect(body.deliveryChannels[0]?.readerDescription).toBe(
        '架空の読者説明',
      );
    });
  },
);
