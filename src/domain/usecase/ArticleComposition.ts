import type {
  LanguageReasoningEffort,
  LanguageSchemaName,
} from './adapter-interface/LanguageModel';
import type {
  ReviewerPrompt,
  SourceMaterialPrompt,
  StyleGuidePrompt,
  StyleReferenceArticlePrompt,
} from './ContentGenerationPrompts';

export const readerCount = 7;
export const voteStages = [
  'vote1',
  'vote2',
  'vote3',
  'vote4',
  'vote5',
  'vote6',
  'vote7',
] as const;
export const draftStages = ['draft1', 'draft2', 'draft3'] as const;
export type CompositionStage =
  | 'plan'
  | (typeof voteStages)[number]
  | (typeof draftStages)[number]
  | 'read'
  | 'finish'
  | 'grounding';

export const compositionStageGroups: ReadonlyArray<
  ReadonlyArray<CompositionStage>
> = [['plan'], voteStages, draftStages, ['read'], ['finish'], ['grounding']];

export const nextCompositionStages = (
  completed: ReadonlySet<string>,
): CompositionStage[] => {
  for (const group of compositionStageGroups) {
    const missing = group.filter((stage) => !completed.has(stage));
    if (missing.length > 0) return missing;
  }
  return [];
};

export const compositionStageEffort: Record<
  CompositionStage,
  LanguageReasoningEffort
> = {
  plan: 'medium',
  ...Object.fromEntries(voteStages.map((stage) => [stage, 'low'])),
  draft1: 'high',
  draft2: 'high',
  draft3: 'high',
  read: 'medium',
  finish: 'high',
  grounding: 'low',
} as Record<CompositionStage, LanguageReasoningEffort>;

export type CompositionContext = {
  seriesTitle: string;
  purpose: string;
  episodeAim: string;
  writerPersona: string;
  audienceDescription: string;
  reviewers: ReviewerPrompt[];
  styleGuide: StyleGuidePrompt | null;
  referenceArticles: StyleReferenceArticlePrompt[];
  sourceMaterials: SourceMaterialPrompt[];
};

export type PlanOutput = {
  subjectIdeas: string[];
  learnings: string[];
  readers: string[];
  top: Array<{
    subject: string;
    opening: string;
    strangeLine: string;
    lineBeforeStrangeLine: string;
    takeaway: string;
  }>;
};
export type VoteOutput = {
  subjects: Array<{ number: number; impression: string }>;
  learnings: Array<{ number: number }>;
};
export type DraftOutput = { subject: string; body: string };
export type ReadingOutput = {
  readings: Array<{
    draft: number;
    stoppedAt: string | null;
    likedLines: string[];
    unneededLines: string[];
    snagPhrases: string[];
    takeaway: string;
    interestScore: number;
    learningScore: number;
  }>;
  bestDraft: number;
  improvements: string[];
};
export type FinishOutput = { title: string; body: string };
export type GroundingLine = {
  lineNumber: number;
  text: string;
  sourceType: 'sourceMaterial' | 'writerStyleReferenceArticle' | 'none';
  sourceId: string | null;
  quote: string;
};
export type GroundingOutput = { lines: GroundingLine[] };

export type LineEvidence = {
  lineNumber: number;
  sourceType: GroundingLine['sourceType'];
  sourceId: string | null;
  quote: string;
};

export const subjectPoints = [4, 3, 2, 1] as const;
export const learningPoints = [3, 2, 1] as const;

export const displayOrder = (count: number, readerIndex: number): number[] =>
  Array.from({ length: count }, (_, index) => index)
    .map((index) => ({
      index,
      key: ((index * 7 + readerIndex * 5) % count) + index / 100,
    }))
    .sort((left, right) => left.key - right.key)
    .map((item) => item.index);

export type VoteRecord = { readerIndex: number; output: VoteOutput };

export type RankedSubject = {
  subjectIndex: number;
  subject: string;
  points: number;
  voters: number;
  impression: string;
};
export type RankedLearning = {
  learningIndex: number;
  learning: string;
  points: number;
};

const originalIndex = (
  count: number,
  readerIndex: number,
  displayNumber: number,
): number => {
  const index = displayOrder(count, readerIndex)[displayNumber - 1];
  if (index === undefined)
    throw new Error(`vote number ${displayNumber} is out of range`);
  return index;
};

const assertVotePicks = (
  listed: number[],
  maximum: number,
  label: string,
): void => {
  if (listed.length > maximum)
    throw new Error(`a reader may pick at most ${maximum} ${label}`);
  if (new Set(listed).size !== listed.length)
    throw new Error(`a reader picked the same ${label} twice`);
};

export const draftStageOf = (
  reading: ReadingOutput,
): (typeof draftStages)[number] => {
  const stage = draftStages[reading.bestDraft - 1];
  if (!stage) throw new Error(`bestDraft ${reading.bestDraft} is not a draft`);
  return stage;
};

export const requireStageOutput = (
  outputs: Partial<Record<CompositionStage, unknown>>,
  stage: CompositionStage,
): unknown => {
  const value = outputs[stage];
  if (value === undefined)
    throw new Error(`composition stage ${stage} has no saved output`);
  return value;
};

export const rankSubjects = (
  plan: PlanOutput,
  votes: VoteRecord[],
): RankedSubject[] => {
  const tally = new Map<number, RankedSubject>();
  for (const vote of votes) {
    assertVotePicks(
      vote.output.subjects.map((item) => item.number),
      subjectPoints.length,
      'subjects',
    );
    vote.output.subjects.forEach((item, position) => {
      const index = originalIndex(
        plan.subjectIdeas.length,
        vote.readerIndex,
        item.number,
      );
      const points = subjectPoints[position] ?? 0;
      const current = tally.get(index) ?? {
        subjectIndex: index,
        subject: plan.subjectIdeas[index] ?? '',
        points: 0,
        voters: 0,
        impression: item.impression,
      };
      tally.set(index, {
        ...current,
        points: current.points + points,
        voters: current.voters + 1,
      });
    });
  }
  return [...tally.values()].sort(
    (left, right) =>
      right.points - left.points || left.subjectIndex - right.subjectIndex,
  );
};

export const rankLearnings = (
  plan: PlanOutput,
  votes: VoteRecord[],
): RankedLearning[] => {
  const tally = new Map<number, RankedLearning>();
  for (const vote of votes) {
    assertVotePicks(
      vote.output.learnings.map((item) => item.number),
      learningPoints.length,
      'learnings',
    );
    vote.output.learnings.forEach((item, position) => {
      const index = originalIndex(
        plan.learnings.length,
        vote.readerIndex,
        item.number,
      );
      const points = learningPoints[position] ?? 0;
      const current = tally.get(index) ?? {
        learningIndex: index,
        learning: plan.learnings[index] ?? '',
        points: 0,
      };
      tally.set(index, { ...current, points: current.points + points });
    });
  }
  return [...tally.values()].sort(
    (left, right) =>
      right.points - left.points || left.learningIndex - right.learningIndex,
  );
};

export const craft = `面白くて、ためになる便りの書き方
- 読む人は、仕事の合間にスマートフォンで流し読みする。1回読んだだけで場面が全部分かるように、起きた順に、ふつうの言葉で、人に話すように書く。気の利いた省略や、思わせぶりな一文で終わらせない。何が起きていたのか、なぜそんなことになったのかを、ちゃんと種明かしする。
- 話の形は「頼んだこと → 出てきたもの（一見ちゃんとしている）→ あれ、と思った所 → 実はこうだった（種明かし）→ 数字か一言のオチ」。種明かしで読む人が笑う。種明かしのすぐ後に、いちばん短い文で数字か一言を置く。
- 面白さは、出来事の当人（人でも機械でも）が大まじめに、もっともな理由で、とんでもないことをしている所にある。その「もっともな理由」を1文で書く。書き手は、ばかにせず、困りながらも少し感心している。書き手の一言のツッコミは1回だけ入れてよい。
- 件名は、読む人が自分の部下や取引先にされたら「え？」となる出来事を、1回で意味が分かる1文にする。頼んだことと、起きたことの落差を入れる。数字があれば使う。28字以内。言い回しで引っ張らず、起きたことそのもので引っ張る。
- 学びは、助言や教えではなく、書き手の側の気づきとして書く。読む人は「〜しましょう」「〜と聞いてみるとよいです」「〜という手があります」に入った所で読むのをやめる。オチの後に、この出来事で裏返った思い込みを1文で言い切り（例: 安いほうを選んだつもりが、置き場所の家賃を払っていました）、続けて、それで実際に何を変えたかを1文か2文で書く。変えたことは、読む人がそのまままねできる具体さにする。別の会社や別の職場のたとえ話を足さない。
- 終わりは、変えたことのうち少し笑える事実か、静かな一言で軽く閉じる。売り込み、呼びかけ、次回予告を書かない。
- ライターの体験談を作らない。「私も先週〜しました」のような、素材にない出来事は書かない。素材にある人のきつい言葉は、話に要る所だけを引く。
手本（架空の会社の話。書き方だけをまねて、中身と言い回しは使わない）
件名: 「多めに頼んで」と言ったら、椅子が200脚来ました
先月、会議室の椅子が足りなくなり、新しく入った人に「多めに頼んでおいて」とお願いしました。
翌週、トラックが2台来ました。椅子が200脚です。会議室には40脚しか入りません。
本人に聞くと、理由がありました。200脚からは送料が無料になり、1脚あたりがいちばん安かったのです。たしかに、計算は合っています。
残りの160脚は、いま廊下にあります。
「多めに」と言った私は、50脚くらいのつもりでした。でも、それは私の頭の中にしかありませんでした。
それ以来、当社の依頼書には「上限」の欄があります。
廊下の椅子は、立ち話をする人に好評です。`;

const writingRules = `守ること: 素材にある事実だけを使う。素材にない出来事、数字、せりふ、人の経歴、感情を作らない。技術の専門語を使わない。丸括弧、見出し、箇条書き、感嘆符を使わない。1文ごとに改行し、段落の間は空行。仕事の便りとして品のある「です」「ます」を使い、くだけた言い方、幼い言い方をしない。素材に署名や配信停止文がある場合だけそれらを含める。`;

const section = (heading: string, value: string) => `${heading}\n${value}`;
const numbered = (items: string[]) =>
  items.map((item, index) => `${index + 1}. ${item}`).join('\n');
const numberedLines = (text: string) =>
  text
    .split('\n')
    .map((line, index) => `${index + 1}: ${line}`)
    .join('\n');
const references = (items: StyleReferenceArticlePrompt[]) =>
  items.length === 0
    ? 'なし'
    : items
        .map(
          (item) =>
            `ID: ${item.id}\nタイトル: ${item.title}\n本文:\n${item.body}`,
        )
        .join('\n\n---\n\n');
const materials = (items: SourceMaterialPrompt[]) =>
  items.length === 0
    ? 'なし'
    : items
        .map(
          (item) =>
            `ID: ${item.id}\n種類: ${item.kind}\nタイトル: ${item.title}\n本文:\n${item.body}`,
        )
        .join('\n\n---\n\n');
const guide = (item: StyleGuidePrompt | null) =>
  item
    ? `状態: ${item.status}\n${item.items
        .map(
          (guideItem) =>
            `観点: ${guideItem.aspect}\n方針: ${guideItem.policy}\n引用: ${guideItem.quote}`,
        )
        .join('\n\n')}`
    : 'なし';
const reviewerList = (items: ReviewerPrompt[]) =>
  items.length === 0
    ? 'なし'
    : items
        .map(
          (item) =>
            `名称: ${item.name}\n視点: ${item.viewpoint}\n指示: ${item.instruction}`,
        )
        .join('\n\n---\n\n');
const writerAndStyle = (context: CompositionContext) =>
  [
    section('ライターのペルソナ', context.writerPersona),
    section('レビュアー', reviewerList(context.reviewers)),
    section('文体ガイド', guide(context.styleGuide)),
    section('リファレンス記事', references(context.referenceArticles)),
    section('素材（新しい順）', materials(context.sourceMaterials)),
  ].join('\n\n');

const draftSystemPrompt = `あなたは下のライター本人です。受信箱で開かれ、最後の行まで読まれる便りを1通書いてください。件名は指定された件名を使います。指定された学びは、オチの直後に1文で入れ、続けて実際に何を変えたかを書いてください。学びを助言や手順にしないでください。書いた後に、無くても話が通る文、同じことを言い直している文、どの会社の便りにも書ける文を全部削ってください。本文の字数は、素材、読者の説明、または文体ガイドで指定された長さに従い、一文一行にしてください。\n\n${craft}\n\n${writingRules}`;
export const draftVariations = [
  '特に指定はありません。',
  '話に入る場所を、いちばん変な一言のできるだけ近くにします。',
  'ライターの仕事の目線が、学びの一文に効いているようにします。',
] as const;

const voteSystemPrompt = `あなたは次の読者です。読者の説明に書かれた人として、仕事始めの朝の受信箱を思い浮かべてください。与えられた件名の候補のうち、手を止めて開くものを、開きたい順に最大4つ、番号と、頭に浮かんだことを一言で書いてください。学びの候補のうち、「うちのことだ」と思い当たり、人に話したくなるものを、強い順に1つから3つ、番号で選んでください。`;

export const compositionSystemPrompts: Record<CompositionStage, string> = {
  plan: `あなたは、忙しい経営者が受信箱で思わず開く便りを長年作ってきた編集者です。下の素材から、件名を15案、学びを10案、出してください。件名は、言い方だけの違いを1案と数えず、どの瞬間を切り取るか、誰の言葉か、どこに落差があるかを変えます。学びは、この出来事で裏返った思い込みを、書き手の側の気づきとして1文で言い切ったものにします。助言、別の職場のたとえ話は書きません。次に、上位5案について、話の入り方（挨拶の次の最初の2文）、もっともな理由、種明かしの1文、オチの1文を書いてください。最後に、読者の説明から、業種、立場、年齢の違う7人の読者の像を作ってください。\n\n${craft}\n\n${writingRules}`,
  vote1: voteSystemPrompt,
  vote2: voteSystemPrompt,
  vote3: voteSystemPrompt,
  vote4: voteSystemPrompt,
  vote5: voteSystemPrompt,
  vote6: voteSystemPrompt,
  vote7: voteSystemPrompt,
  draft1: draftSystemPrompt,
  draft2: draftSystemPrompt,
  draft3: draftSystemPrompt,
  read: `あなたは次の読者です。届いた便り3通を、1文ずつ、続きを読むかやめるかを決めながら読んでください。便りごとに、やめた文（なければ null）、にやっとした文の原文、要らない文の原文、引っかかった言い方の原文、自分の言葉で言う学び、10点満点の面白さと学びを、甘くせずに書いてください。最後に一番良い1通の番号と、それをもっと良くするために直す所を3つまで書いてください。`,
  finish: `あなたは日本語の会社の便りの編集者です。選ばれた下書きを、読者の感想と直しの指示に従って仕上げてください。指定された学びは1文で本文に残し、助言にしないでください。ライターの体験談を作らないでください。件名と本文を返します。\n\n${craft}\n\n${writingRules}`,
  grounding: `あなたは日本語の会社の便りの事実確認者です。本文を1行ずつ見て、各行の根拠になる素材か参考記事のIDと、その行が使っている逐語の引用を示してください。根拠がない行はsourceTypeをnone、sourceIdはnull、quoteは空にしてください。text には本文の行を一字も変えずに写してください。`,
};

export const compositionUserPrompts = {
  plan: (context: CompositionContext) =>
    [
      section('連載タイトル', context.seriesTitle),
      section('目的', context.purpose),
      section('今回の狙い', context.episodeAim),
      section('読者の説明', context.audienceDescription),
      writerAndStyle(context),
    ].join('\n\n'),
  vote: (input: {
    readerProfile: string;
    plan: PlanOutput;
    readerIndex: number;
  }) => {
    const subjectOrder = displayOrder(
      input.plan.subjectIdeas.length,
      input.readerIndex,
    );
    const learningOrder = displayOrder(
      input.plan.learnings.length,
      input.readerIndex,
    );
    return [
      section('あなたの人物像', input.readerProfile),
      section(
        '件名の候補',
        numbered(
          subjectOrder.map((index) => input.plan.subjectIdeas[index] ?? ''),
        ),
      ),
      section(
        '学びの候補',
        numbered(
          learningOrder.map((index) => input.plan.learnings[index] ?? ''),
        ),
      ),
    ].join('\n\n');
  },
  draft: (input: {
    context: CompositionContext;
    plan: PlanOutput;
    subject: string;
    learning: string;
    variation: string;
  }) =>
    [
      section('件名', input.subject),
      section('学び（オチの直後に1文で入れる）', input.learning),
      section('企画', JSON.stringify(input.plan, null, 2)),
      section('書く際の方針', input.variation),
      section('読者の説明', input.context.audienceDescription),
      writerAndStyle(input.context),
    ].join('\n\n'),
  read: (input: { audienceDescription: string; drafts: DraftOutput[] }) =>
    [
      section('読者の説明', input.audienceDescription),
      ...input.drafts.map((draft, index) =>
        section(
          `便り${index + 1}`,
          `件名: ${draft.subject}\n本文:\n${numberedLines(draft.body)}`,
        ),
      ),
    ].join('\n\n'),
  finish: (input: {
    context: CompositionContext;
    draft: DraftOutput;
    reading: ReadingOutput;
    learning: string;
  }) =>
    [
      section('選ばれた下書きの件名', input.draft.subject),
      section('選ばれた下書きの本文', input.draft.body),
      section('本文に1文で残す気づき', input.learning),
      section(
        '読者の直しの指示',
        input.reading.improvements.map((item) => `- ${item}`).join('\n'),
      ),
      section('読者の説明', input.context.audienceDescription),
      writerAndStyle(input.context),
    ].join('\n\n'),
  grounding: (input: { context: CompositionContext; finish: FinishOutput }) =>
    [
      section('件名', input.finish.title),
      section('本文（行番号付き）', numberedLines(input.finish.body)),
      section('素材（新しい順）', materials(input.context.sourceMaterials)),
      section('リファレンス記事', references(input.context.referenceArticles)),
    ].join('\n\n'),
};

const lineSchema = {
  type: 'object',
  properties: {
    lineNumber: { type: 'integer' },
    text: { type: 'string' },
    sourceType: {
      type: 'string',
      enum: ['sourceMaterial', 'writerStyleReferenceArticle', 'none'],
    },
    sourceId: { type: ['string', 'null'] },
    quote: { type: 'string' },
  },
  required: ['lineNumber', 'text', 'sourceType', 'sourceId', 'quote'],
  additionalProperties: false,
};
const stringArray = { type: 'array', items: { type: 'string' } };
const draftSchema = {
  type: 'object',
  properties: { subject: { type: 'string' }, body: { type: 'string' } },
  required: ['subject', 'body'],
  additionalProperties: false,
};

export const compositionSchemas: Record<
  CompositionStage,
  { schemaName: LanguageSchemaName; jsonSchema: Record<string, unknown> }
> = {
  plan: {
    schemaName: 'compositionPlan',
    jsonSchema: {
      type: 'object',
      properties: {
        subjectIdeas: stringArray,
        learnings: stringArray,
        readers: stringArray,
        top: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              subject: { type: 'string' },
              opening: { type: 'string' },
              strangeLine: { type: 'string' },
              lineBeforeStrangeLine: { type: 'string' },
              takeaway: { type: 'string' },
            },
            required: [
              'subject',
              'opening',
              'strangeLine',
              'lineBeforeStrangeLine',
              'takeaway',
            ],
            additionalProperties: false,
          },
        },
      },
      required: ['subjectIdeas', 'learnings', 'readers', 'top'],
      additionalProperties: false,
    },
  },
  vote1: voteSchema(),
  vote2: voteSchema(),
  vote3: voteSchema(),
  vote4: voteSchema(),
  vote5: voteSchema(),
  vote6: voteSchema(),
  vote7: voteSchema(),
  draft1: { schemaName: 'compositionDraft', jsonSchema: draftSchema },
  draft2: { schemaName: 'compositionDraft', jsonSchema: draftSchema },
  draft3: { schemaName: 'compositionDraft', jsonSchema: draftSchema },
  read: {
    schemaName: 'compositionReading',
    jsonSchema: {
      type: 'object',
      properties: {
        readings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              draft: { type: 'integer' },
              stoppedAt: { type: ['string', 'null'] },
              likedLines: stringArray,
              unneededLines: stringArray,
              snagPhrases: stringArray,
              takeaway: { type: 'string' },
              interestScore: { type: 'integer' },
              learningScore: { type: 'integer' },
            },
            required: [
              'draft',
              'stoppedAt',
              'likedLines',
              'unneededLines',
              'snagPhrases',
              'takeaway',
              'interestScore',
              'learningScore',
            ],
            additionalProperties: false,
          },
        },
        bestDraft: { type: 'integer' },
        improvements: stringArray,
      },
      required: ['readings', 'bestDraft', 'improvements'],
      additionalProperties: false,
    },
  },
  finish: {
    schemaName: 'compositionFinish',
    jsonSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, body: { type: 'string' } },
      required: ['title', 'body'],
      additionalProperties: false,
    },
  },
  grounding: {
    schemaName: 'compositionGrounding',
    jsonSchema: {
      type: 'object',
      properties: { lines: { type: 'array', items: lineSchema } },
      required: ['lines'],
      additionalProperties: false,
    },
  },
};

function voteSchema(): {
  schemaName: LanguageSchemaName;
  jsonSchema: Record<string, unknown>;
} {
  return {
    schemaName: 'compositionVote',
    jsonSchema: {
      type: 'object',
      properties: {
        subjects: {
          type: 'array',
          minItems: 1,
          maxItems: subjectPoints.length,
          items: {
            type: 'object',
            properties: {
              number: { type: 'integer' },
              impression: { type: 'string' },
            },
            required: ['number', 'impression'],
            additionalProperties: false,
          },
        },
        learnings: {
          type: 'array',
          minItems: 1,
          maxItems: learningPoints.length,
          items: {
            type: 'object',
            properties: { number: { type: 'integer' } },
            required: ['number'],
            additionalProperties: false,
          },
        },
      },
      required: ['subjects', 'learnings'],
      additionalProperties: false,
    },
  };
}

export const reconcileLineEvidences = (
  finishedBody: string,
  grounding: GroundingLine[],
): LineEvidence[] =>
  finishedBody.split('\n').map((text, index) => {
    const lineNumber = index + 1;
    const matched = grounding.find(
      (line) => line.lineNumber === lineNumber && line.text === text,
    );
    if (!matched || matched.sourceType === 'none')
      return { lineNumber, sourceType: 'none', sourceId: null, quote: '' };
    return {
      lineNumber,
      sourceType: matched.sourceType,
      sourceId: matched.sourceId,
      quote: matched.quote,
    };
  });

export type RevisionComposition = {
  subjectCandidates: Array<{
    rank: number;
    subject: string;
    impression: string;
  }>;
  selectedSubject: string;
  finishedSubject: string | null;
  selectionReason: string;
  readerFeedback: {
    stoppedAt: string | null;
    likedLines: string[];
    unneededLines: string[];
    takeaway: string;
    interestScore: number;
    learningScore: number;
  };
};

export const compositionFromStages = (
  outputs: Partial<Record<CompositionStage, unknown>>,
): RevisionComposition | null => {
  const plan = outputs.plan as PlanOutput | undefined;
  const reading = outputs.read as ReadingOutput | undefined;
  const votes: VoteRecord[] = voteStages.flatMap((stage, readerIndex) => {
    const output = outputs[stage] as VoteOutput | undefined;
    return output ? [{ readerIndex, output }] : [];
  });
  if (!plan || !reading || votes.length !== readerCount) return null;
  const best = reading.readings.find(
    (item) => item.draft === reading.bestDraft,
  );
  const draftStage = draftStages[reading.bestDraft - 1];
  const draft = draftStage
    ? (outputs[draftStage] as DraftOutput | undefined)
    : undefined;
  const ranked = rankSubjects(plan, votes);
  if (!best || !draft || ranked.length === 0) return null;
  const finish = outputs.finish as FinishOutput | undefined;
  const top = ranked[0];
  if (!top) return null;
  const chosen = ranked.find((item) => item.subject === draft.subject) ?? top;
  const tally = `7人の読者のうち${chosen.voters}人が選び、合計${chosen.points}点`;
  const isTopRanked = chosen === top;
  return {
    subjectCandidates: ranked.map((item, index) => ({
      rank: index + 1,
      subject: item.subject,
      impression: item.impression,
    })),
    selectedSubject: chosen.subject,
    finishedSubject:
      finish && finish.title !== chosen.subject ? finish.title : null,
    selectionReason: isTopRanked
      ? tally
      : `${tally}。下書き${draftStages.length}本の通し読みで、この件名の下書きが選ばれた。`,
    readerFeedback: {
      stoppedAt: best.stoppedAt,
      likedLines: best.likedLines,
      unneededLines: best.unneededLines,
      takeaway: best.takeaway,
      interestScore: best.interestScore,
      learningScore: best.learningScore,
    },
  };
};

export const draftWithInputSubject = (
  output: unknown,
  outputs: Partial<Record<CompositionStage, unknown>>,
): DraftOutput => {
  const plan = requireStageOutput(outputs, 'plan') as PlanOutput;
  const votes: VoteRecord[] = voteStages.map((stage, readerIndex) => ({
    readerIndex,
    output: requireStageOutput(outputs, stage) as VoteOutput,
  }));
  const top = rankSubjects(plan, votes)[0];
  if (!top) throw new Error('the votes ranked no subject');
  return { ...(output as DraftOutput), subject: top.subject };
};
