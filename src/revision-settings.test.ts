import { describe, expect, it } from 'vitest';
import { createArticlePreparation } from './testing/articlePreparation';
import { registerPreparationHooks } from './testing/preparation';
import { runScheduledTasks } from './runScheduledTasks';

const requestJson = (
  app: { request: (path: string, init: RequestInit) => Promise<Response> },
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

type SavedSetting = {
  revisionId: string;
  writer: { id: string; name: string; persona: string };
  styleGuide: { version: number; status: string; items: unknown[] } | null;
  channels: { name: string; readerDescription: string }[];
};
type ArticleBody = {
  writer?: { id: string; name: string; persona: string };
  styleGuide?: { version: number; status: string; items: unknown[] } | null;
  revisions: { id: string; number: number }[];
  revisionSettings?: SavedSetting[];
};

const insertConfirmedStyleGuide = async (
  database: {
    prepare: (sql: string) => {
      bind: (...args: unknown[]) => { run: () => Promise<unknown> };
    };
  },
  writerId: string,
  items: unknown[],
) =>
  database
    .prepare(
      'INSERT INTO style_guides (id,writer_id,version,items,status) VALUES (?,?,?,?,?)',
    )
    .bind(
      `style-guide-${writerId}-1`,
      writerId,
      1,
      JSON.stringify(items),
      'confirmed',
    )
    .run();

const styleItems = [
  { aspect: '語尾', policy: '敬体で書く', quote: '〜です。' },
];

describe('revision settings saved with each revision (flag on)', () => {
  const setup = createArticlePreparation({ webOperationMenusEnabled: true });
  registerPreparationHooks(setup.preparation);

  it('keeps the writer and style guide that wrote a revision after they change', async () => {
    const prepared = setup.prepared();
    const { app, dependencies } = prepared.context;
    const cookie = prepared.cookie;
    const articlePath = `/api/tenants/example-corp/articles/${prepared.articleId}`;
    const before = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    const writerId = before.writer!.id;
    await insertConfirmedStyleGuide(
      dependencies.database,
      writerId,
      styleItems,
    );

    await requestJson(
      app,
      `${articlePath}/writer-revisions`,
      'POST',
      {},
      cookie,
    );
    await runScheduledTasks(dependencies);
    const first = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    const savedFirst = first.revisionSettings!.find(
      (setting) => setting.revisionId === first.revisions.at(-1)!.id,
    )!;
    expect(savedFirst.writer.name).toBe('試験 ライター');
    expect(savedFirst.writer.persona).toBe('展示会を取材する');
    expect(savedFirst.styleGuide).toEqual({
      version: 1,
      status: 'confirmed',
      items: styleItems,
    });
    expect(savedFirst.channels.length).toBeGreaterThan(0);

    await requestJson(
      app,
      `/api/tenants/example-corp/writers/${writerId}`,
      'PUT',
      { name: '改名 ライター', persona: '別の人物像' },
      cookie,
    );
    await dependencies.database
      .prepare('UPDATE style_guides SET items=? WHERE writer_id=?')
      .bind(
        JSON.stringify([
          { aspect: '語尾', policy: '常体で書く', quote: '〜だ。' },
        ]),
        writerId,
      )
      .run();

    const after = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    const stillSaved = after.revisionSettings!.find(
      (setting) => setting.revisionId === first.revisions.at(-1)!.id,
    )!;
    expect(stillSaved).toEqual(savedFirst);
    expect(after.writer?.name).toBe('改名 ライター');
  });

  it('gives a human-edited revision the settings of the revision it was based on', async () => {
    const prepared = setup.prepared();
    const { app, dependencies } = prepared.context;
    const cookie = prepared.cookie;
    const articlePath = `/api/tenants/example-corp/articles/${prepared.articleId}`;
    await requestJson(
      app,
      `${articlePath}/writer-revisions`,
      'POST',
      {},
      cookie,
    );
    await runScheduledTasks(dependencies);
    const first = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    const writerId = first.writer!.id;
    const base = first.revisions.at(-1)!;

    const edit = await requestJson(
      app,
      `${articlePath}/revisions`,
      'POST',
      {
        title: '手直し',
        body: '手直しの本文',
        baseRevisionNumber: base.number,
      },
      cookie,
    );
    expect(edit.status).toBe(201);
    await requestJson(
      app,
      `/api/tenants/example-corp/writers/${writerId}`,
      'PUT',
      { name: '改名 ライター', persona: '別の人物像' },
      cookie,
    );

    const after = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    const baseSetting = after.revisionSettings!.find(
      (setting) => setting.revisionId === base.id,
    )!;
    const editedSetting = after.revisionSettings!.find(
      (setting) => setting.revisionId === after.revisions.at(-1)!.id,
    )!;
    expect(after.revisions.at(-1)!.id).not.toBe(base.id);
    expect(editedSetting.writer.name).toBe(baseSetting.writer.name);
    expect(editedSetting.writer.persona).toBe(baseSetting.writer.persona);
    expect(editedSetting.channels).toEqual(baseSetting.channels);
  });
});

describe('revision settings saved with flag off', () => {
  const setup = createArticlePreparation({ webOperationMenusEnabled: false });
  registerPreparationHooks(setup.preparation);

  it('saves settings but does not return them while the flag is off', async () => {
    const prepared = setup.prepared();
    const { app, dependencies } = prepared.context;
    const cookie = prepared.cookie;
    const articlePath = `/api/tenants/example-corp/articles/${prepared.articleId}`;
    await requestJson(
      app,
      `${articlePath}/writer-revisions`,
      'POST',
      {},
      cookie,
    );
    await runScheduledTasks(dependencies);
    const count = await dependencies.database
      .prepare('SELECT COUNT(*) AS n FROM revision_settings')
      .first<{ n: number }>();
    const body = (await (
      await app.request(articlePath, { headers: { Cookie: cookie } })
    ).json()) as ArticleBody;
    expect(Number(count?.n)).toBe(body.revisions.length);
    expect(body).not.toHaveProperty('revisionSettings');
  });
});
