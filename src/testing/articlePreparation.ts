import { runScheduledTasks } from '../runScheduledTasks';
import {
  captureDatabaseSnapshot,
  createTestingApp,
  initialAccounts,
  signIn,
  type DatabaseSnapshot,
} from './app';
import { createPreparation, type PreparationStep } from './preparation';

export type ArticleSetupOptions = {
  reviewSeverities?: number[] | number[][];
  articleDeliveryEnabled?: boolean;
  articleCompositionEnabled?: boolean;
  selfSignupEnabled?: boolean;
  webOperationMenusEnabled?: boolean;
};

export type ArticleSetupContext = Awaited<ReturnType<typeof createTestingApp>>;

export type PreparedArticle = {
  context: ArticleSetupContext;
  cookie: string;
  channelId: string;
  seriesId: string;
  articleId: string;
  snapshot: DatabaseSnapshot;
};

const requireDefined = <T>(value: T | undefined, name: string): T => {
  if (value === undefined) throw new Error(`${name} is not prepared yet`);
  return value;
};

const succeeded = (response: Response) =>
  response.status >= 200 && response.status < 300;

export const createArticlePreparation = (
  setupOptions: ArticleSetupOptions,
  articleOptions: { readerDescription?: string } = {},
  extra: { approveFirstRevision?: boolean } = {},
) => {
  const parts: {
    context?: ArticleSetupContext;
    cookie?: string;
    writerId?: string;
    channelId?: string;
    seriesId?: string;
    articleId?: string;
    snapshot?: DatabaseSnapshot;
  } = {};
  const post = (
    path: string,
    method: string,
    body: unknown,
    cookie: string,
  ) => {
    const app = requireDefined(parts.context, 'context').app;
    return app.request(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    });
  };
  const steps: PreparationStep[] = [
    async () => {
      parts.context = await createTestingApp(setupOptions);
    },
    async () => {
      const context = requireDefined(parts.context, 'context');
      parts.cookie = await signIn(
        context.app,
        initialAccounts.owner.email,
        initialAccounts.owner.password,
      );
    },
    async () => {
      const cookie = requireDefined(parts.cookie, 'cookie');
      const writer = await post(
        '/api/tenants/example-corp/writers',
        'POST',
        { name: '試験 ライター', persona: '展示会を取材する' },
        cookie,
      );
      const reviewer = await post(
        '/api/tenants/example-corp/reviewers',
        'POST',
        {
          name: '試験 レビュアー',
          viewpoint: '読者',
          instruction: '厳密に確認',
        },
        cookie,
      );
      const material = await post(
        '/api/tenants/example-corp/source-materials',
        'POST',
        {
          kind: 'exhibition',
          title: 'Example Event 2026',
          source: '試験資料',
          body: 'Example article body',
        },
        cookie,
      );
      const channel = await post(
        '/api/tenants/example-corp/delivery-channels',
        'POST',
        {
          name: '展示会配信',
          readerDescription: articleOptions.readerDescription ?? '展示会読者',
        },
        cookie,
      );
      if (![writer, reviewer, material, channel].every(succeeded))
        throw new Error('article setup request failed');
      parts.writerId = ((await writer.json()) as { id: string }).id;
      parts.channelId = ((await channel.json()) as { id: string }).id;
    },
    async () => {
      const context = requireDefined(parts.context, 'context');
      const cookie = requireDefined(parts.cookie, 'cookie');
      const series = await post(
        '/api/tenants/example-corp/series',
        'POST',
        {
          writerId: requireDefined(parts.writerId, 'writerId'),
          title: '展示会レポート',
          purpose: '価値を伝える',
          articleCount: 1,
          deliveryChannelIds: [requireDefined(parts.channelId, 'channelId')],
        },
        cookie,
      );
      if (!succeeded(series)) throw new Error('series setup request failed');
      parts.seriesId = ((await series.json()) as { id: string }).id;
      await runScheduledTasks(context.dependencies);
    },
    async () => {
      const context = requireDefined(parts.context, 'context');
      const cookie = requireDefined(parts.cookie, 'cookie');
      const planApproval = await post(
        `/api/tenants/example-corp/series/${requireDefined(parts.seriesId, 'seriesId')}/plan-approval`,
        'PUT',
        {},
        cookie,
      );
      if (!succeeded(planApproval)) throw new Error('plan approval failed');
      await runScheduledTasks(context.dependencies);
    },
    async () => {
      const context = requireDefined(parts.context, 'context');
      const cookie = requireDefined(parts.cookie, 'cookie');
      const articles = await context.app.request(
        '/api/tenants/example-corp/articles',
        { headers: { Cookie: cookie } },
      );
      parts.articleId = ((await articles.json()) as { items: { id: string }[] })
        .items[0]?.id;
      requireDefined(parts.articleId, 'articleId');
    },
    async () => {
      if (!extra.approveFirstRevision) return;
      const cookie = requireDefined(parts.cookie, 'cookie');
      const approval = await post(
        `/api/tenants/example-corp/articles/${requireDefined(parts.articleId, 'articleId')}/approval`,
        'PUT',
        { revisionNumber: 1 },
        cookie,
      );
      if (!succeeded(approval)) throw new Error('article approval failed');
    },
    async () => {
      parts.snapshot = await captureDatabaseSnapshot(
        requireDefined(parts.context, 'context').dependencies.database,
      );
    },
  ];
  const prepared = (): PreparedArticle => ({
    context: requireDefined(parts.context, 'context'),
    cookie: requireDefined(parts.cookie, 'cookie'),
    channelId: requireDefined(parts.channelId, 'channelId'),
    seriesId: requireDefined(parts.seriesId, 'seriesId'),
    articleId: requireDefined(parts.articleId, 'articleId'),
    snapshot: requireDefined(parts.snapshot, 'snapshot'),
  });
  return { preparation: createPreparation(steps), prepared };
};
