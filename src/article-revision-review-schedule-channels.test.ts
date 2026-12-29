import { describe, expect, it } from 'vitest';
import { createArticlePreparation } from './testing/articlePreparation';
import { registerPreparationHooks } from './testing/preparation';
import { createTestingApp, initialAccounts, signIn } from './testing/app';
import { runScheduledTasks } from './runScheduledTasks';

const requestJson = (
  app: ReturnType<typeof import('./createApp').createApp>,
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
) =>
  app.request(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const invitationTokenFromUrl = (invitationUrl: string) =>
  new URL(invitationUrl).pathname.split('/').filter(Boolean).at(-1) as string;

const articleSetup = createArticlePreparation({});

describe('article revision and delivery channel contracts', () => {
  registerPreparationHooks(articleSetup.preparation);

  it('returns revision ids that identify the revision referenced by each review', async () => {
    const prepared = articleSetup.prepared();
    const context = {
      ...prepared.context,
      cookie: prepared.cookie,
      articleId: prepared.articleId,
    };
    await requestJson(
      context.app,
      `/api/tenants/example-corp/articles/${context.articleId}/writer-revisions`,
      'POST',
      {},
      context.cookie,
    );
    await runScheduledTasks(context.dependencies);
    const response = await context.app.request(
      `/api/tenants/example-corp/articles/${context.articleId}`,
      { headers: { Cookie: context.cookie } },
    );
    const body = (await response.json()) as {
      revisions: { id?: string; number: number }[];
      reviews: { articleRevisionId: string }[];
    };
    expect(response.status).toBe(200);
    expect(
      body.revisions.every((revision) => typeof revision.id === 'string'),
    ).toBe(true);
    expect(
      body.reviews.every((review) =>
        body.revisions.some(
          (revision) => revision.id === review.articleRevisionId,
        ),
      ),
    ).toBe(true);
  });

  it.each(['seriesArticleEdit', 'deliveryScheduling'] as const)(
    'lists tenant channels for a user with %s and filters to visible channels',
    async (permission) => {
      const context = await createTestingApp();
      const ownerCookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
      const first = await requestJson(
        context.app,
        '/api/tenants/example-corp/delivery-channels',
        'POST',
        { name: '表示する配信', readerDescription: '読者' },
        ownerCookie,
      );
      await requestJson(
        context.app,
        '/api/tenants/example-corp/delivery-channels',
        'POST',
        { name: '表示しない配信', readerDescription: '読者' },
        ownerCookie,
      );
      const role = await requestJson(
        context.app,
        '/api/tenants/example-corp/roles',
        'POST',
        { name: `試験${permission}`, permissions: [permission] },
        ownerCookie,
      );
      const invitation = await requestJson(
        context.app,
        '/api/tenants/example-corp/user-invitations',
        'POST',
        {
          email: `${permission}@example.test`,
          roleId: (await role.json()).id,
          deliveryChannelIds: [((await first.json()) as { id: string }).id],
        },
        ownerCookie,
      );
      const token = invitationTokenFromUrl(
        ((await invitation.json()) as { invitationUrl: string }).invitationUrl,
      );
      const accepted = await requestJson(
        context.app,
        `/api/invitations/${token}/acceptance`,
        'POST',
        { name: '試験 利用者', password: 'FixtureChannelPassword2026!' },
      );
      const cookie = accepted.headers.get('set-cookie')?.split(';', 1)[0];
      const response = await context.app.request(
        '/api/tenants/example-corp/delivery-channels',
        { headers: { Cookie: cookie ?? '' } },
      );
      const body = (await response.json()) as {
        items: { name: string }[];
        total: number;
      };
      expect(response.status).toBe(200);
      expect(body.items.map((channel) => channel.name)).toEqual([
        '表示する配信',
      ]);
      expect(body.total).toBe(1);
    },
  );

  it('returns 403 for a user with none of the channel listing permissions', async () => {
    const context = await createTestingApp();
    const ownerCookie = await signIn(
      context.app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const role = await requestJson(
      context.app,
      '/api/tenants/example-corp/roles',
      'POST',
      { name: '試験権限なし', permissions: ['seriesArticleView'] },
      ownerCookie,
    );
    const invitation = await requestJson(
      context.app,
      '/api/tenants/example-corp/user-invitations',
      'POST',
      {
        email: 'no-channel-permission@example.test',
        roleId: (await role.json()).id,
        deliveryChannelIds: [],
      },
      ownerCookie,
    );
    const token = invitationTokenFromUrl(
      ((await invitation.json()) as { invitationUrl: string }).invitationUrl,
    );
    const accepted = await requestJson(
      context.app,
      `/api/invitations/${token}/acceptance`,
      'POST',
      { name: '試験 権限なし', password: 'FixtureNoChannelPassword2026!' },
    );
    const response = await context.app.request(
      '/api/tenants/example-corp/delivery-channels',
      {
        headers: {
          Cookie: accepted.headers.get('set-cookie')?.split(';', 1)[0] ?? '',
        },
      },
    );
    expect(response.status).toBe(403);
  });
});
