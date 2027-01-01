import type { AppDependencies } from './appDependencies';
import { notifyOperatorError } from './domain/usecase/notifyOperatorError';
import { deliveryLateCutoff } from './domain/entity/Delivery';
import { recordOperatorErrorReport } from './recordOperatorErrorReport';
import {
  compositionSchemas,
  compositionStageEffort,
  compositionSystemPrompts,
  compositionUserPrompts,
  draftVariations,
  draftStageOf,
  draftWithInputSubject,
  draftStages,
  nextCompositionStages,
  rankLearnings,
  rankSubjects,
  reconcileLineEvidences,
  requireStageOutput,
  voteStages,
  type CompositionContext,
  type CompositionStage,
  type DraftOutput,
  type FinishOutput,
  type GroundingOutput,
  type PlanOutput,
  type ReadingOutput,
  type VoteOutput,
  type VoteRecord,
} from './domain/usecase/ArticleComposition';
import {
  composeArticleUserPrompt,
  composeReviewUserPrompt,
  composeRevisionUserPrompt,
  composeSeriesPlanUserPrompt,
  composeStyleGuideUserPrompt,
  contentSystemPrompts,
  languageModelSchemas,
  type DeliveryChannelPrompt,
  type ReviewLineCommentPrompt,
  type ReviewerPrompt,
  type SeriesPlanPrompt,
  type SourceMaterialPrompt,
  type StyleGuidePrompt,
  type StyleReferenceArticlePrompt,
} from './domain/usecase/ContentGenerationPrompts';

const newId = () => crypto.randomUUID();
type DatabaseRow = Record<string, unknown>;
const rows = async (
  database: AppDependencies['database'],
  sql: string,
  ...values: unknown[]
) =>
  (
    await database
      .prepare(sql)
      .bind(...values)
      .all()
  ).results as DatabaseRow[];
const row = async (
  database: AppDependencies['database'],
  sql: string,
  ...values: unknown[]
) =>
  (await database
    .prepare(sql)
    .bind(...values)
    .first()) as DatabaseRow | null;
const deliveryCredential = (
  value: string | undefined,
): { host: string; token: string } | null => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { host?: unknown; token?: unknown };
    return typeof parsed.host === 'string' && typeof parsed.token === 'string'
      ? { host: parsed.host, token: parsed.token }
      : null;
  } catch {
    return null;
  }
};
const endpointHostname = (value: string): string | null => {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
};
const recordUsage = async (
  dependencies: AppDependencies,
  tenantId: unknown,
  purpose: string,
  result: Awaited<ReturnType<AppDependencies['languageModel']['complete']>>,
) => {
  const costUsd =
    (result.inputTokens * 8 + result.outputTokens * 40) / 1_000_000;
  await dependencies.database
    .prepare('INSERT INTO llm_usages VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(
      newId(),
      tenantId,
      purpose,
      result.model,
      result.inputTokens,
      result.cachedInputTokens,
      result.outputTokens,
      costUsd,
      dependencies.clock.now().toISOString(),
    )
    .run();
};

const asStyleGuide = (value: DatabaseRow | null): StyleGuidePrompt | null => {
  if (!value) return null;
  return {
    status: String(value.status),
    items:
      (JSON.parse(String(value.items)) as StyleGuidePrompt['items'] | null) ??
      [],
  };
};
const styleReferences = (items: DatabaseRow[]): StyleReferenceArticlePrompt[] =>
  items.map((item) => ({
    id: String(item.id),
    title: String(item.title),
    body: String(item.body),
  }));
const sourceMaterials = (items: DatabaseRow[]): SourceMaterialPrompt[] =>
  items.map((item) => ({
    id: String(item.id),
    kind: String(item.kind),
    title: String(item.title),
    body: String(item.body),
  }));
const deliveryChannels = (items: DatabaseRow[]): DeliveryChannelPrompt[] =>
  items.map((item) => ({
    name: String(item.name),
    readerDescription: String(item.reader_description),
  }));
const reviewerPrompts = (items: DatabaseRow[]): ReviewerPrompt[] =>
  items.map((item) => ({
    name: String(item.name),
    viewpoint: String(item.viewpoint),
    instruction: String(item.instruction),
  }));

async function writerContext(dependencies: AppDependencies, writerId: unknown) {
  const writer = await row(
    dependencies.database,
    'SELECT * FROM writers WHERE id=?',
    writerId,
  );
  if (!writer) throw new Error(`Writer not found: ${String(writerId)}`);
  const references = styleReferences(
    await rows(
      dependencies.database,
      'SELECT * FROM style_references WHERE writer_id=? ORDER BY id',
      writerId,
    ),
  );
  const confirmed = await row(
    dependencies.database,
    'SELECT * FROM style_guides WHERE writer_id=? AND status="confirmed" ORDER BY version DESC LIMIT 1',
    writerId,
  );
  const latest =
    confirmed ??
    (await row(
      dependencies.database,
      'SELECT * FROM style_guides WHERE writer_id=? ORDER BY version DESC LIMIT 1',
      writerId,
    ));
  return {
    writer,
    references,
    styleGuide: asStyleGuide(latest),
    styleGuideVersion: latest ? Number(latest.version) : null,
  };
}
async function seriesContext(
  dependencies: AppDependencies,
  series: DatabaseRow,
) {
  const writer = await writerContext(dependencies, series.writer_id);
  const channels = await rows(
    dependencies.database,
    'SELECT c.* FROM delivery_channels c JOIN series_channels sc ON sc.channel_id=c.id WHERE sc.series_id=?',
    series.id,
  );
  const materials = await rows(
    dependencies.database,
    'SELECT * FROM source_materials WHERE tenant_id=? ORDER BY imported_at DESC, id DESC',
    series.tenant_id,
  );
  const reviewerRows = await rows(
    dependencies.database,
    'SELECT * FROM reviewers WHERE tenant_id=?',
    series.tenant_id,
  );
  const episodes = await rows(
    dependencies.database,
    'SELECT sequence,aim FROM episodes WHERE series_id=? ORDER BY sequence',
    series.id,
  );
  return {
    ...writer,
    channels: deliveryChannels(channels),
    materials: sourceMaterials(materials),
    reviewers: reviewerPrompts(reviewerRows),
    plan: {
      episodes: episodes.map((item) => ({
        sequence: Number(item.sequence),
        aim: String(item.aim),
      })),
    } satisfies SeriesPlanPrompt,
  };
}

async function claimJob(
  dependencies: AppDependencies,
  jobKey: string,
  kind: string,
  targetId: string,
): Promise<DatabaseRow | null> {
  const now = dependencies.clock.now().toISOString();
  const leaseUntil = new Date(
    dependencies.clock.now().getTime() + 5 * 60_000,
  ).toISOString();
  await dependencies.database
    .prepare('INSERT OR IGNORE INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(newId(), jobKey, kind, targetId, 'pending', 0, null, null, now, now)
    .run();
  const claimed = await dependencies.database
    .prepare(
      'UPDATE llm_jobs SET status="running",lease_until=?,updated_at=? WHERE job_key=? AND attempts<3 AND (status="pending" OR (status="failed" AND lease_until IS NULL) OR (status="running" AND lease_until<=?))',
    )
    .bind(leaseUntil, now, jobKey, now)
    .run();
  if (claimed.meta.changes !== 1) return null;
  return row(
    dependencies.database,
    'SELECT * FROM llm_jobs WHERE job_key=?',
    jobKey,
  );
}
async function executeJob<T>(
  dependencies: AppDependencies,
  jobKey: string,
  kind: string,
  targetId: string,
  work: () => Promise<T>,
): Promise<{ consumed: boolean; value: T | null }> {
  const job = await claimJob(dependencies, jobKey, kind, targetId);
  if (!job) return { consumed: false, value: null };
  try {
    const value = await work();
    await dependencies.database
      .prepare(
        'UPDATE llm_jobs SET status="done",lease_until=NULL,error=NULL,updated_at=? WHERE id=?',
      )
      .bind(dependencies.clock.now().toISOString(), job.id)
      .run();
    return { consumed: true, value };
  } catch (error) {
    await dependencies.database
      .prepare(
        'UPDATE llm_jobs SET status="failed",attempts=attempts+1,lease_until=NULL,error=?,updated_at=? WHERE id=?',
      )
      .bind(
        error instanceof Error ? error.message : String(error),
        dependencies.clock.now().toISOString(),
        job.id,
      )
      .run();
    return { consumed: true, value: null };
  }
}

async function processStyleGuide(
  dependencies: AppDependencies,
): Promise<boolean> {
  const guide = await row(
    dependencies.database,
    dependencies.webOperationMenusEnabled
      ? "SELECT sg.* FROM style_guides sg LEFT JOIN llm_jobs j ON j.job_key='styleGuide:' || sg.id WHERE sg.status='draft' AND sg.items='[]' AND (j.id IS NULL OR (j.status='pending' AND j.attempts<3) OR (j.status='failed' AND j.attempts<3 AND j.lease_until IS NULL) OR (j.status='running' AND j.attempts<3 AND j.lease_until<=?)) ORDER BY sg.version DESC, sg.id DESC LIMIT 1"
      : 'SELECT * FROM style_guides WHERE status="draft" ORDER BY version, id LIMIT 1',
    ...(dependencies.webOperationMenusEnabled
      ? [dependencies.clock.now().toISOString()]
      : []),
  );
  if (!guide) return false;
  const writer = await writerContext(dependencies, guide.writer_id);
  const result = await executeJob(
    dependencies,
    `styleGuide:${guide.id}`,
    'styleGuide',
    String(guide.id),
    async () => {
      const response = await dependencies.languageModel.complete({
        schemaName: 'styleGuide',
        systemPrompt: contentSystemPrompts.styleGuide,
        userPrompt: composeStyleGuideUserPrompt({
          writerPersona: String(writer.writer.persona),
          referenceArticles: writer.references,
        }),
        jsonSchema: languageModelSchemas.styleGuide,
      });
      const items = (response.output as { items?: unknown[] }).items ?? [];
      await dependencies.database
        .prepare('UPDATE style_guides SET items=? WHERE id=?')
        .bind(JSON.stringify(items), guide.id)
        .run();
      await recordUsage(
        dependencies,
        writer.writer.tenant_id,
        'styleGuide',
        response,
      );
    },
  );
  return result.consumed;
}
async function processPlan(dependencies: AppDependencies): Promise<boolean> {
  const series = await row(
    dependencies.database,
    'SELECT * FROM series WHERE plan_status="writing" ORDER BY id LIMIT 1',
  );
  if (!series) return false;
  const context = await seriesContext(dependencies, series);
  const result = await executeJob(
    dependencies,
    `seriesPlan:${series.id}`,
    'seriesPlan',
    String(series.id),
    async () => {
      const response = await dependencies.languageModel.complete({
        schemaName: 'seriesPlan',
        systemPrompt: contentSystemPrompts.seriesPlan,
        userPrompt: composeSeriesPlanUserPrompt({
          seriesTitle: String(series.title),
          purpose: String(series.purpose),
          articleCount: Number(series.article_count),
          writerPersona: String(context.writer.persona),
          deliveryChannels: context.channels,
          styleGuide: context.styleGuide,
          sourceMaterials: context.materials,
          referenceArticles: context.references,
        }),
        jsonSchema: languageModelSchemas.seriesPlan,
      });
      const output = response.output as {
        episodes: Array<{ sequence: number; aim: string }>;
      };
      for (
        let sequence = 1;
        sequence <= Number(series.article_count);
        sequence += 1
      ) {
        const episode = output.episodes.find(
          (item) => item.sequence === sequence,
        ) ?? { sequence, aim: '素材の価値を伝える' };
        await dependencies.database
          .prepare('INSERT OR REPLACE INTO episodes VALUES (?,?,?)')
          .bind(series.id, sequence, episode.aim)
          .run();
      }
      await dependencies.database
        .prepare('UPDATE series SET plan_status="awaitingApproval" WHERE id=?')
        .bind(series.id)
        .run();
      await recordUsage(dependencies, series.tenant_id, 'seriesPlan', response);
    },
  );
  return result.consumed;
}
async function ensureArticles(dependencies: AppDependencies): Promise<void> {
  for (const series of await rows(
    dependencies.database,
    'SELECT * FROM series WHERE plan_status="approved"',
  )) {
    for (
      let sequence = 1;
      sequence <= Number(series.article_count);
      sequence += 1
    ) {
      const existing = await row(
        dependencies.database,
        'SELECT id FROM articles WHERE series_id=? AND sequence=?',
        series.id,
        sequence,
      );
      if (existing) continue;
      const episode = await row(
        dependencies.database,
        'SELECT aim FROM episodes WHERE series_id=? AND sequence=?',
        series.id,
        sequence,
      );
      await dependencies.database
        .prepare('INSERT INTO articles VALUES (?,?,?,?,?,?)')
        .bind(
          newId(),
          series.id,
          series.writer_id,
          sequence,
          episode?.aim ?? '',
          'reviewing',
        )
        .run();
    }
  }
}
async function articlePromptContext(
  dependencies: AppDependencies,
  series: DatabaseRow,
  article: DatabaseRow,
) {
  const context = await seriesContext(dependencies, series);
  const earlier = await rows(
    dependencies.database,
    'SELECT * FROM articles WHERE series_id=? AND sequence<? ORDER BY sequence',
    series.id,
    article.sequence,
  );
  const earlierEpisodes = [] as Array<{
    sequence: number;
    title: string;
    body: string;
  }>;
  for (const previous of earlier) {
    const revision = await row(
      dependencies.database,
      'SELECT title,body FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
      previous.id,
    );
    if (revision)
      earlierEpisodes.push({
        sequence: Number(previous.sequence),
        title: String(revision.title),
        body: String(revision.body),
      });
  }
  return { context, episodeAim: String(article.aim), earlierEpisodes };
}
async function createArticleRevision(
  dependencies: AppDependencies,
  series: DatabaseRow,
  article: DatabaseRow,
  revision: DatabaseRow | null,
  reviews: DatabaseRow[],
): Promise<void> {
  const { context, episodeAim, earlierEpisodes } = await articlePromptContext(
    dependencies,
    series,
    article,
  );
  const input = {
    seriesTitle: String(series.title),
    purpose: String(series.purpose),
    articleCount: Number(series.article_count),
    writerPersona: String(context.writer.persona),
    deliveryChannels: context.channels,
    reviewers: context.reviewers,
    styleGuide: context.styleGuide,
    sourceMaterials: context.materials,
    referenceArticles: context.references,
    plan: context.plan,
    episodeSequence: Number(article.sequence),
    episodeAim,
    earlierEpisodes,
  };
  const reviewComments = reviews.flatMap(
    (review) =>
      JSON.parse(String(review.comments)) as ReviewLineCommentPrompt[],
  );
  const response = await dependencies.languageModel.complete({
    schemaName: 'article',
    systemPrompt: contentSystemPrompts.article,
    userPrompt: revision
      ? composeRevisionUserPrompt({
          articlePrompt: input,
          currentTitle: String(revision.title),
          currentBody: String(revision.body),
          reviewComments,
        })
      : composeArticleUserPrompt(input),
    jsonSchema: languageModelSchemas.article,
  });
  const output = response.output as {
    title: string;
    body: string;
    lineEvidences: unknown[];
  };
  await saveRevision(
    dependencies,
    article,
    context,
    Number(revision?.number ?? 0) + 1,
    output,
  );
  await recordUsage(dependencies, series.tenant_id, 'article', response);
}
type SeriesContext = Awaited<ReturnType<typeof seriesContext>>;
async function saveRevision(
  dependencies: AppDependencies,
  article: DatabaseRow,
  context: SeriesContext,
  revisionNumber: number,
  output: { title: string; body: string; lineEvidences: unknown[] },
): Promise<void> {
  const revisionId = newId();
  await dependencies.database
    .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(
      revisionId,
      article.id,
      revisionNumber,
      output.title,
      output.body,
      JSON.stringify(output.lineEvidences),
      null,
      null,
      null,
    )
    .run();
  await dependencies.database
    .prepare(
      'INSERT INTO revision_settings (revision_id,writer_id,writer_name,writer_persona,style_guide_version,style_guide_status,style_guide_items,channels) VALUES (?,?,?,?,?,?,?,?)',
    )
    .bind(
      revisionId,
      String(context.writer.id),
      String(context.writer.name),
      String(context.writer.persona),
      context.styleGuideVersion,
      context.styleGuide?.status ?? null,
      JSON.stringify(context.styleGuide?.items ?? []),
      JSON.stringify(context.channels),
    )
    .run();
}
const compositionPrompt = (
  stage: CompositionStage,
  context: CompositionContext,
  outputs: Partial<Record<CompositionStage, unknown>>,
): string => {
  const saved = <T>(name: CompositionStage): T =>
    requireStageOutput(outputs, name) as T;
  if (stage === 'plan') return compositionUserPrompts.plan(context);
  if (stage.startsWith('vote'))
    return compositionUserPrompts.vote({
      readerProfile:
        saved<PlanOutput>('plan').readers[
          voteStages.indexOf(stage as (typeof voteStages)[number])
        ] ?? '',
      plan: saved<PlanOutput>('plan'),
      readerIndex: voteStages.indexOf(stage as (typeof voteStages)[number]),
    });
  if (stage.startsWith('draft')) {
    const plan = saved<PlanOutput>('plan');
    const votes = compositionVotes(outputs);
    const subject = rankSubjects(plan, votes)[0];
    const learning = rankLearnings(plan, votes)[0];
    if (!subject || !learning)
      throw new Error('the votes chose no subject or no learning');
    return compositionUserPrompts.draft({
      context,
      plan,
      subject: subject.subject,
      learning: learning.learning,
      variation:
        draftVariations[
          draftStages.indexOf(stage as (typeof draftStages)[number])
        ] ?? '',
    });
  }
  if (stage === 'read')
    return compositionUserPrompts.read({
      audienceDescription: context.audienceDescription,
      drafts: draftStages.map((name) => saved<DraftOutput>(name)),
    });
  if (stage === 'finish') {
    const reading = saved<ReadingOutput>('read');
    const chosen = draftStageOf(reading);
    const plan = saved<PlanOutput>('plan');
    const votes = compositionVotes(outputs);
    const learning = rankLearnings(plan, votes)[0];
    if (!learning) throw new Error('the votes chose no learning');
    return compositionUserPrompts.finish({
      context,
      draft: saved<DraftOutput>(chosen),
      reading,
      learning: learning.learning,
    });
  }
  return compositionUserPrompts.grounding({
    context,
    finish: saved<FinishOutput>('finish'),
  });
};
const compositionVotes = (
  outputs: Partial<Record<CompositionStage, unknown>>,
): VoteRecord[] =>
  voteStages.map((stage, readerIndex) => ({
    readerIndex,
    output: requireStageOutput(outputs, stage) as VoteOutput,
  }));
async function processFirstRevisionStage(
  dependencies: AppDependencies,
  series: DatabaseRow,
  article: DatabaseRow,
): Promise<boolean> {
  const stored = await rows(
    dependencies.database,
    'SELECT stage,output FROM composition_stages WHERE article_id=? AND revision_number=1',
    article.id,
  );
  const outputs: Partial<Record<CompositionStage, unknown>> = {};
  for (const item of stored)
    outputs[String(item.stage) as CompositionStage] = JSON.parse(
      String(item.output),
    );
  const stages = nextCompositionStages(
    new Set(stored.map((item) => String(item.stage))),
  );
  const context = await seriesContext(dependencies, series);
  if (stages.length === 0) {
    const finalized = await executeJob(
      dependencies,
      `composition:${article.id}:1:finalize`,
      'composition',
      String(article.id),
      async () => {
        const finish = requireStageOutput(outputs, 'finish') as FinishOutput;
        const grounding = requireStageOutput(
          outputs,
          'grounding',
        ) as GroundingOutput;
        await saveRevision(dependencies, article, context, 1, {
          title: finish.title,
          body: finish.body,
          lineEvidences: reconcileLineEvidences(finish.body, grounding.lines),
        });
      },
    );
    return finalized.consumed;
  }
  const promptContext: CompositionContext = {
    seriesTitle: String(series.title),
    purpose: String(series.purpose),
    episodeAim: String(article.aim),
    writerPersona: String(context.writer.persona),
    reviewers: context.reviewers,
    audienceDescription: context.channels
      .map((channel) => `${channel.name}: ${channel.readerDescription}`)
      .join('\n'),
    styleGuide: context.styleGuide,
    referenceArticles: context.references,
    sourceMaterials: context.materials,
  };
  const results = await Promise.all(
    stages.map((stage) =>
      executeJob(
        dependencies,
        `composition:${article.id}:1:${stage}`,
        'composition',
        String(article.id),
        async () => {
          const spec = compositionSchemas[stage];
          const response = await dependencies.languageModel.complete({
            schemaName: spec.schemaName,
            systemPrompt: compositionSystemPrompts[stage],
            userPrompt: compositionPrompt(stage, promptContext, outputs),
            jsonSchema: spec.jsonSchema,
            reasoningEffort: compositionStageEffort[stage],
          });
          await dependencies.database
            .prepare('INSERT INTO composition_stages VALUES (?,?,?,?,?)')
            .bind(
              article.id,
              1,
              stage,
              JSON.stringify(
                stage.startsWith('draft')
                  ? draftWithInputSubject(response.output, outputs)
                  : response.output,
              ),
              dependencies.clock.now().toISOString(),
            )
            .run();
          await recordUsage(
            dependencies,
            series.tenant_id,
            'article',
            response,
          );
        },
      ),
    ),
  );
  return results.some((result) => result.consumed);
}
async function processArticleWriteOrRevision(
  dependencies: AppDependencies,
): Promise<boolean> {
  const candidates = await rows(
    dependencies.database,
    'SELECT a.*,s.title AS series_title,s.purpose,s.article_count,s.tenant_id,s.writer_id AS series_writer_id FROM articles a JOIN series s ON s.id=a.series_id WHERE s.plan_status="approved" ORDER BY a.sequence',
  );
  for (const article of candidates) {
    const revision = await row(
      dependencies.database,
      'SELECT * FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
      article.id,
    );
    const reviews = revision
      ? await rows(
          dependencies.database,
          'SELECT * FROM reviews WHERE revision_id=?',
          revision.id,
        )
      : [];
    const severe = reviews.some((review) =>
      (JSON.parse(String(review.comments)) as Array<{ severity: number }>).some(
        (comment) => comment.severity >= 4,
      ),
    );
    const legacyJob = revision
      ? null
      : await row(
          dependencies.database,
          'SELECT * FROM llm_jobs WHERE job_key=?',
          `article:${article.id}:1`,
        );
    const legacyJobStillClaimable =
      legacyJob !== null &&
      String(legacyJob.status) !== 'done' &&
      Number(legacyJob.attempts) < 3;
    if (
      !revision &&
      dependencies.articleCompositionEnabled &&
      !legacyJobStillClaimable
    ) {
      const series = await row(
        dependencies.database,
        'SELECT * FROM series WHERE id=?',
        article.series_id,
      );
      if (!series) continue;
      if (await processFirstRevisionStage(dependencies, series, article))
        return true;
      continue;
    }
    if (!revision || (severe && Number(revision.number) < 3)) {
      const series = await row(
        dependencies.database,
        'SELECT * FROM series WHERE id=?',
        article.series_id,
      );
      if (!series) continue;
      const jobType = revision ? 'revision' : 'article';
      const result = await executeJob(
        dependencies,
        `${jobType}:${article.id}:${Number(revision?.number ?? 0) + 1}`,
        jobType,
        String(article.id),
        () =>
          createArticleRevision(
            dependencies,
            series,
            article,
            revision,
            reviews,
          ),
      );
      if (result.consumed) return true;
    }
  }
  return false;
}
async function processWriterRevision(
  dependencies: AppDependencies,
): Promise<boolean> {
  const now = dependencies.clock.now().toISOString();
  const job = await row(
    dependencies.database,
    'SELECT * FROM llm_jobs WHERE kind="writer-revision" AND ((status="pending" AND attempts<3) OR (status="failed" AND lease_until IS NULL AND attempts<3) OR (status="running" AND attempts<3 AND lease_until<=?)) ORDER BY created_at,id LIMIT 1',
    now,
  );
  if (!job) return false;
  const result = await executeJob(
    dependencies,
    String(job.job_key),
    String(job.kind),
    String(job.target_id),
    async () => {
      const article = await row(
        dependencies.database,
        'SELECT * FROM articles WHERE id=?',
        job.target_id,
      );
      if (!article)
        throw new Error(`Article not found: ${String(job.target_id)}`);
      if (article.status === 'writing' || article.status === 'reviewing')
        throw new Error(`Article is ${String(article.status)}`);
      const activeDelivery = await row(
        dependencies.database,
        'SELECT status FROM deliveries WHERE article_id=? AND status IN ("sent","sending") LIMIT 1',
        article.id,
      );
      if (activeDelivery)
        throw new Error(
          `Article has ${String(activeDelivery.status)} delivery`,
        );
      const series = await row(
        dependencies.database,
        'SELECT * FROM series WHERE id=? AND plan_status="approved"',
        article.series_id,
      );
      if (!series)
        throw new Error(
          `Approved series not found: ${String(article.series_id)}`,
        );
      const revision = await row(
        dependencies.database,
        'SELECT * FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
        article.id,
      );
      if (!revision)
        throw new Error(`Revision not found: ${String(article.id)}`);
      const reviews = await rows(
        dependencies.database,
        'SELECT * FROM reviews WHERE revision_id=?',
        revision.id,
      );
      await createArticleRevision(
        dependencies,
        series,
        article,
        revision,
        reviews,
      );
      await dependencies.database
        .prepare('UPDATE articles SET status="reviewing" WHERE id=?')
        .bind(article.id)
        .run();
    },
  );
  return result.consumed;
}
async function processReviews(dependencies: AppDependencies): Promise<boolean> {
  const candidates = await rows(
    dependencies.database,
    'SELECT a.id AS article_id,a.series_id,a.sequence,a.aim,s.tenant_id FROM articles a JOIN series s ON s.id=a.series_id WHERE s.plan_status="approved" AND a.status IN ("writing","reviewing")',
  );
  for (const article of candidates) {
    const revision = await row(
      dependencies.database,
      'SELECT * FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
      article.article_id,
    );
    if (!revision) continue;
    const reviewers = await rows(
      dependencies.database,
      'SELECT * FROM reviewers WHERE tenant_id=?',
      article.tenant_id,
    );
    const channels = await rows(
      dependencies.database,
      'SELECT c.* FROM delivery_channels c JOIN series_channels sc ON sc.channel_id=c.id WHERE sc.series_id=?',
      article.series_id,
    );
    const missing = [] as Array<{
      reviewer: DatabaseRow;
      channel: DatabaseRow;
    }>;
    for (const reviewer of reviewers)
      for (const channel of channels) {
        const existing = await row(
          dependencies.database,
          'SELECT id FROM reviews WHERE revision_id=? AND reviewer_id=? AND channel_id=?',
          revision.id,
          reviewer.id,
          channel.id,
        );
        if (!existing) missing.push({ reviewer, channel });
      }
    if (missing.length === 0) {
      const reviewRows = await rows(
        dependencies.database,
        'SELECT * FROM reviews WHERE revision_id=?',
        revision.id,
      );
      const severe = reviewRows.some((review) =>
        (
          JSON.parse(String(review.comments)) as Array<{ severity: number }>
        ).some((comment) => comment.severity >= 4),
      );
      if (!severe || Number(revision.number) >= 3)
        await dependencies.database
          .prepare('UPDATE articles SET status="awaitingApproval" WHERE id=?')
          .bind(article.article_id)
          .run();
      continue;
    }
    const result = await executeJob(
      dependencies,
      `reviews:${revision.id}`,
      'review',
      String(revision.id),
      async () => {
        await Promise.all(
          missing.map(async ({ reviewer, channel }) => {
            const materials = sourceMaterials(
              await rows(
                dependencies.database,
                'SELECT * FROM source_materials WHERE tenant_id=? ORDER BY imported_at DESC,id DESC',
                article.tenant_id,
              ),
            );
            const response = await dependencies.languageModel.complete({
              schemaName: 'review',
              systemPrompt: contentSystemPrompts.review,
              userPrompt: composeReviewUserPrompt({
                reviewerViewpoint: String(reviewer.viewpoint),
                reviewerInstruction: String(reviewer.instruction),
                deliveryChannel: {
                  name: String(channel.name),
                  readerDescription: String(channel.reader_description),
                },
                articleTitle: String(revision.title),
                articleBody: String(revision.body),
                sourceMaterials: materials,
              }),
              jsonSchema: languageModelSchemas.review,
            });
            const comments = (response.output as { lineComments: unknown[] })
              .lineComments;
            await dependencies.database
              .prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?)')
              .bind(
                newId(),
                revision.id,
                reviewer.id,
                channel.id,
                JSON.stringify(comments),
                comments.some(
                  (comment) =>
                    Number((comment as { severity: number }).severity) >= 4,
                )
                  ? 'findings'
                  : 'noFindings',
              )
              .run();
            await recordUsage(
              dependencies,
              article.tenant_id,
              'review',
              response,
            );
          }),
        );
      },
    );
    if (result.consumed) return true;
  }
  return false;
}
const deliveryRequestTimeoutMs = 10_000;
async function processDeliveries(dependencies: AppDependencies): Promise<void> {
  const now = dependencies.clock.now().toISOString();
  const lateCutoff = deliveryLateCutoff(dependencies.clock.now());
  await dependencies.database
    .prepare(
      'UPDATE deliveries SET status="onHold",lease_until=NULL,next_attempt_at=NULL WHERE (status="scheduled" OR (status="sending" AND lease_until<=?)) AND scheduled_at<?',
    )
    .bind(now, lateCutoff)
    .run();
  const due = await rows(
    dependencies.database,
    'SELECT * FROM deliveries WHERE (status="scheduled" OR (status="sending" AND lease_until<=?)) AND scheduled_at<=? AND scheduled_at>=? AND (next_attempt_at IS NULL OR next_attempt_at<=?)',
    now,
    now,
    lateCutoff,
    now,
  );
  for (const delivery of due) {
    const lease = new Date(
      dependencies.clock.now().getTime() + 120_000,
    ).toISOString();
    const claim = await dependencies.database
      .prepare(
        'UPDATE deliveries SET status="sending",lease_until=? WHERE id=? AND (status="scheduled" OR (status="sending" AND lease_until<=?))',
      )
      .bind(lease, delivery.id, now)
      .run();
    if (claim.meta.changes !== 1) continue;
    const article = await row(
      dependencies.database,
      'SELECT * FROM articles WHERE id=?',
      delivery.article_id,
    );
    const latest = await row(
      dependencies.database,
      'SELECT * FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
      delivery.article_id,
    );
    if (!article || !latest || !latest.approved_by) {
      await dependencies.database
        .prepare(
          'UPDATE deliveries SET status="onHold",lease_until=NULL WHERE id=?',
        )
        .bind(delivery.id)
        .run();
      continue;
    }
    const integration = await row(
      dependencies.database,
      'SELECT * FROM integrations WHERE channel_id=?',
      delivery.channel_id,
    );
    if (integration?.mode !== 'push' || !integration.endpoint_url) {
      await dependencies.database
        .prepare(
          'UPDATE deliveries SET status="scheduled",lease_until=NULL WHERE id=?',
        )
        .bind(delivery.id)
        .run();
      continue;
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': String(delivery.id),
    };
    const credentialReference = integration.credential_reference
      ? String(integration.credential_reference)
      : null;
    if (credentialReference?.startsWith('DELIVERY_')) {
      const credential = deliveryCredential(
        dependencies.secrets[credentialReference],
      );
      if (
        credential &&
        endpointHostname(String(integration.endpoint_url)) === credential.host
      )
        headers.Authorization = `Bearer ${credential.token}`;
    }
    let response: Response | null = null;
    try {
      response = await dependencies.httpClient(
        String(integration.endpoint_url),
        {
          method: 'POST',
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(deliveryRequestTimeoutMs),
          body: JSON.stringify({
            deliveryId: delivery.id,
            deliveryChannelId: delivery.channel_id,
            scheduledAt: delivery.scheduled_at,
            title: latest.title,
            body: latest.body,
          }),
        },
      );
    } catch (error) {
      console.error(error);
      try {
        const detail =
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
        await recordOperatorErrorReport(
          dependencies.database,
          dependencies.clock,
          {
            source: 'scheduled-task',
            summary: 'Scheduled task failed',
            detail,
          },
        );
      } catch (recordError) {
        console.error(recordError);
      }
    }
    if (response?.ok) {
      await dependencies.database
        .prepare(
          'UPDATE deliveries SET status="sent",sent_revision_id=?,lease_until=NULL WHERE id=?',
        )
        .bind(latest.id, delivery.id)
        .run();
      await dependencies.database
        .prepare('UPDATE articles SET status="delivered" WHERE id=?')
        .bind(article.id)
        .run();
      continue;
    }
    const attempts = Number(delivery.attempts ?? 0) + 1;
    if (attempts >= 4) {
      await dependencies.database
        .prepare(
          'UPDATE deliveries SET status="failed",attempts=?,next_attempt_at=NULL,lease_until=NULL WHERE id=?',
        )
        .bind(attempts, delivery.id)
        .run();
      const series = await row(
        dependencies.database,
        'SELECT tenant_id FROM series WHERE id=?',
        article.series_id,
      );
      const owners = await rows(
        dependencies.database,
        'SELECT u.email FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.tenant_id=? AND r.fixed=1 AND ur.status="active"',
        series?.tenant_id,
      );
      for (const owner of owners)
        await dependencies.mailSender.send({
          to: String(owner.email),
          subject: '配信に失敗しました',
          text: `配信 ${delivery.id} が失敗しました`,
        });
    } else {
      const delays = [1, 5, 15];
      await dependencies.database
        .prepare(
          'UPDATE deliveries SET status="scheduled",attempts=?,next_attempt_at=?,lease_until=NULL WHERE id=?',
        )
        .bind(
          attempts,
          new Date(
            dependencies.clock.now().getTime() + delays[attempts - 1] * 60_000,
          ).toISOString(),
          delivery.id,
        )
        .run();
    }
  }
}

export async function runScheduledTasks(
  dependencies: AppDependencies,
): Promise<void> {
  if (!dependencies.articleDeliveryEnabled) return;
  const deadline = Date.now() + 10 * 60_000;
  await ensureArticles(dependencies);
  while (Date.now() < deadline) {
    const consumed =
      (await processStyleGuide(dependencies)) ||
      (await processPlan(dependencies)) ||
      (await processWriterRevision(dependencies)) ||
      (await processArticleWriteOrRevision(dependencies)) ||
      (await processReviews(dependencies));
    if (!consumed) break;
  }
  await processDeliveries(dependencies);
}

export async function runScheduledTasksAndNotifyErrors(
  dependencies: Parameters<typeof runScheduledTasks>[0] & {
    operatorNotificationEmail: string;
  },
  scheduledAt: Date = dependencies.clock.now(),
): Promise<void> {
  const startedAt = scheduledAt;
  let schedulerError: unknown = null;
  try {
    await runScheduledTasks(dependencies);
  } catch (error) {
    schedulerError = error;
    console.error(error);
    try {
      const detail =
        error instanceof Error ? (error.stack ?? error.message) : String(error);
      await recordOperatorErrorReport(
        dependencies.database,
        dependencies.clock,
        {
          source: 'scheduled-task',
          summary: 'Scheduled task failed',
          detail,
        },
      );
    } catch (recordError) {
      console.error(recordError);
    }
  }
  if (startedAt.getUTCHours() === 0 && startedAt.getUTCMinutes() === 0) {
    try {
      const todayStart = new Date(
        Date.UTC(
          startedAt.getUTCFullYear(),
          startedAt.getUTCMonth(),
          startedAt.getUTCDate(),
        ),
      );
      const yesterdayStart = new Date(todayStart.getTime() - 86400000);
      const failedJobs = await dependencies.database
        .prepare(
          'SELECT COUNT(*) AS count FROM llm_jobs WHERE status="failed" AND updated_at>=? AND updated_at<?',
        )
        .bind(yesterdayStart.toISOString(), todayStart.toISOString())
        .first<{ count: number }>();
      const scheduledErrors = await dependencies.database
        .prepare(
          'SELECT COUNT(*) AS count FROM operator_error_reports WHERE source="scheduled-task" AND occurred_at>=? AND occurred_at<?',
        )
        .bind(yesterdayStart.toISOString(), todayStart.toISOString())
        .first<{ count: number }>();
      const httpErrors = await dependencies.database
        .prepare(
          'SELECT COUNT(*) AS count FROM operator_error_reports WHERE source="http-request" AND occurred_at>=? AND occurred_at<?',
        )
        .bind(yesterdayStart.toISOString(), todayStart.toISOString())
        .first<{ count: number }>();
      const failedJobCount = Number(failedJobs?.count ?? 0);
      const scheduledErrorCount = Number(scheduledErrors?.count ?? 0);
      const httpErrorCount = Number(httpErrors?.count ?? 0);
      const totalFailureCount =
        failedJobCount + scheduledErrorCount + httpErrorCount;
      if (totalFailureCount > 0)
        await notifyOperatorError(dependencies, {
          source: 'daily-digest',
          summary: `Daily failure digest for ${yesterdayStart.toISOString().slice(0, 10)}`,
          detail: `daily-digest\nFailed llm_jobs: ${failedJobCount}\nScheduled task failures: ${scheduledErrorCount}\nHTTP request failures: ${httpErrorCount}\nTotal failures: ${totalFailureCount}`,
          occurredAt: startedAt,
        });
    } catch (error) {
      console.error(error);
    }
    try {
      await dependencies.database
        .prepare('DELETE FROM operator_error_reports WHERE occurred_at<?')
        .bind(new Date(startedAt.getTime() - 30 * 86400000).toISOString())
        .run();
    } catch (error) {
      console.error(error);
    }
  }
  if (schedulerError !== null) throw schedulerError;
}
