export type StyleReferenceArticlePrompt = {
  id: string;
  title: string;
  body: string;
};

export type SourceMaterialPrompt = {
  id: string;
  kind: string;
  title: string;
  body: string;
};

export type DeliveryChannelPrompt = {
  name: string;
  readerDescription: string;
};

export type ReviewerPrompt = {
  name: string;
  viewpoint: string;
  instruction: string;
};

export type StyleGuidePrompt = {
  status: string;
  items: Array<{ aspect: string; policy: string; quote: string }>;
};

export type SeriesPlanPrompt = {
  episodes: Array<{ sequence: number; aim: string }>;
};

export type ReviewLineCommentPrompt = {
  lineNumber: number;
  severity: number;
  comment: string;
  suggestion: string;
};

const section = (heading: string, value: string) => `${heading}\n${value}`;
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
const channels = (items: DeliveryChannelPrompt[]) =>
  items.length === 0
    ? 'なし'
    : items
        .map((item) => `名称: ${item.name}\n読者: ${item.readerDescription}`)
        .join('\n\n---\n\n');
const reviewers = (items: ReviewerPrompt[]) =>
  items.length === 0
    ? 'なし'
    : items
        .map(
          (item) =>
            `名称: ${item.name}\n視点: ${item.viewpoint}\n指示: ${item.instruction}`,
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
export const composeStyleGuideUserPrompt = (input: {
  writerPersona: string;
  referenceArticles: StyleReferenceArticlePrompt[];
}): string =>
  [
    section('ライターのペルソナ', input.writerPersona),
    section(
      'ライタースタイルリファレンス記事',
      references(input.referenceArticles),
    ),
  ].join('\n\n');

export const composeSeriesPlanUserPrompt = (input: {
  seriesTitle: string;
  purpose: string;
  articleCount: number;
  writerPersona: string;
  deliveryChannels: DeliveryChannelPrompt[];
  reviewers?: ReviewerPrompt[];
  styleGuide: StyleGuidePrompt | null;
  sourceMaterials: SourceMaterialPrompt[];
  referenceArticles: StyleReferenceArticlePrompt[];
}): string =>
  [
    section('連載タイトル', input.seriesTitle),
    section('目的', input.purpose),
    section('記事数', String(input.articleCount)),
    section('ライターのペルソナ', input.writerPersona),
    section('デリバリーチャネル', channels(input.deliveryChannels)),
    ...(input.reviewers
      ? [section('レビュアー', reviewers(input.reviewers))]
      : []),
    section('文体ガイド', guide(input.styleGuide)),
    section('素材（新しい順）', materials(input.sourceMaterials)),
    section('リファレンス記事', references(input.referenceArticles)),
  ].join('\n\n');

export const composeArticleUserPrompt = (input: {
  seriesTitle: string;
  purpose: string;
  articleCount: number;
  writerPersona: string;
  deliveryChannels: DeliveryChannelPrompt[];
  reviewers: ReviewerPrompt[];
  styleGuide: StyleGuidePrompt | null;
  sourceMaterials: SourceMaterialPrompt[];
  referenceArticles: StyleReferenceArticlePrompt[];
  plan: SeriesPlanPrompt;
  episodeSequence: number;
  episodeAim: string;
  earlierEpisodes: Array<{ sequence: number; title: string; body: string }>;
}): string =>
  [
    composeSeriesPlanUserPrompt(input),
    section(
      '連載計画',
      input.plan.episodes
        .map((episode) => `第${episode.sequence}回: ${episode.aim}`)
        .join('\n'),
    ),
    section(
      '今回の回',
      `第${input.episodeSequence}回\n狙い: ${input.episodeAim}`,
    ),
    section(
      '以前の回（各回の最新版）',
      input.earlierEpisodes.length === 0
        ? 'なし'
        : input.earlierEpisodes
            .map(
              (episode) =>
                `第${episode.sequence}回\nタイトル: ${episode.title}\n本文:\n${episode.body}`,
            )
            .join('\n\n---\n\n'),
    ),
  ].join('\n\n');

export const composeRevisionUserPrompt = (input: {
  articlePrompt: Parameters<typeof composeArticleUserPrompt>[0];
  currentTitle: string;
  currentBody: string;
  reviewComments: ReviewLineCommentPrompt[];
}): string =>
  [
    composeArticleUserPrompt(input.articlePrompt),
    section('現在の件名', input.currentTitle),
    section(
      '現在の本文（行番号付き）',
      input.currentBody
        .split('\n')
        .map((line, index) => `${index + 1}: ${line}`)
        .join('\n'),
    ),
    `現在の本文の字数: ${Array.from(input.currentBody).length}字`,
    section(
      'レビューの行コメント',
      input.reviewComments.length === 0
        ? 'なし'
        : input.reviewComments
            .map(
              (comment) =>
                `行${comment.lineNumber} / 重大度${comment.severity}\nコメント: ${comment.comment}\n提案: ${comment.suggestion}`,
            )
            .join('\n\n'),
    ),
  ].join('\n\n');

export const composeReviewUserPrompt = (input: {
  reviewerViewpoint: string;
  reviewerInstruction: string;
  deliveryChannel: DeliveryChannelPrompt;
  articleTitle: string;
  articleBody: string;
  sourceMaterials: SourceMaterialPrompt[];
}): string =>
  [
    section('レビュアーの視点', input.reviewerViewpoint),
    section('レビュアーの指示', input.reviewerInstruction),
    section(
      'デリバリーチャネル',
      `名称: ${input.deliveryChannel.name}\n読者: ${input.deliveryChannel.readerDescription}`,
    ),
    section('記事タイトル', input.articleTitle),
    section(
      '記事本文（行番号付き）',
      input.articleBody
        .split('\n')
        .map((line, index) => `${index + 1}: ${line}`)
        .join('\n'),
    ),
    section('事実確認用素材（新しい順）', materials(input.sourceMaterials)),
  ].join('\n\n');

export const languageModelSchemas = {
  styleGuide: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            aspect: {
              type: 'string',
              enum: ['文末', '語彙', '比喩', 'リズム', '構成', '視点'],
            },
            policy: { type: 'string' },
            quote: { type: 'string' },
          },
          required: ['aspect', 'policy', 'quote'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
  seriesPlan: {
    type: 'object',
    properties: {
      episodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sequence: { type: 'integer' },
            aim: { type: 'string' },
          },
          required: ['sequence', 'aim'],
          additionalProperties: false,
        },
      },
    },
    required: ['episodes'],
    additionalProperties: false,
  },
  article: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      body: { type: 'string' },
      lineEvidences: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            lineNumber: { type: 'integer' },
            sourceType: {
              type: 'string',
              enum: ['sourceMaterial', 'writerStyleReferenceArticle', 'none'],
            },
            sourceId: { type: ['string', 'null'] },
            quote: { type: 'string' },
          },
          required: ['lineNumber', 'sourceType', 'sourceId', 'quote'],
          additionalProperties: false,
        },
      },
    },
    required: ['title', 'body', 'lineEvidences'],
    additionalProperties: false,
  },
  review: {
    type: 'object',
    properties: {
      lineComments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            lineNumber: { type: 'integer' },
            severity: { type: 'integer', enum: [1, 2, 3, 4, 5] },
            comment: { type: 'string' },
            suggestion: { type: 'string' },
          },
          required: ['lineNumber', 'severity', 'comment', 'suggestion'],
          additionalProperties: false,
        },
      },
    },
    required: ['lineComments'],
    additionalProperties: false,
  },
} as const;

export const contentSystemPrompts = {
  styleGuide:
    'あなたは日本語の会社メールマガジン編集者です。提示された素材と参考記事だけを読み、具体的な文体ガイドを作成してください。',
  seriesPlan:
    'あなたは日本語の会社メールマガジン編集長です。提示された情報だけを根拠に、目的と各回の狙いが明確な連載計画を作成してください。',
  article: [
    'あなたは下のライター本人です。受信箱で開かれ、最後の行まで読まれるメールマガジンを1通書いてください。文体ガイドに別の定めがあるときは、それに従ってください。',
    '',
    '便りの書き方',
    '- 読む人は、仕事の合間にスマートフォンで開き、1行ごとに次を読むかを決める。どの行の仕事も、次の1行を読ませることだけである。前の行が残した疑問に答え、新しい疑問を1つ残す。',
    '- 伝えるのは、今回の回の狙いの1つだけ。素材を全部使おうとしない。使わない事実は捨てる。',
    '- 件名は、そのまま人に話したくなる出来事か、思い込みを裏切る言い切り。結末は本文に残す。説明の件名（〜のひと言、〜の理由、〜する方法、〜の中身）にしない。28字以内。',
    '- 最初の行は、件名を読んでいない人にも分かる場面から始める。いつもの仕事で、誰が何をしたかが目に浮かぶように書く。前置き、問いかけ、用語の説明をしない。',
    '- 中ほどで、読む人の予想を1度だけ裏切る。なぜそうなったかは、誰でも知っている身近な場面にたとえて1文で言う。',
    '- 結びの前に、読む人が明日そのまま口にできるひと言を「」で1つ渡す。ひと言は、会議で実際に声に出せる話し言葉にする。',
    '- 1文は短いほどよい。15字の文と35字の文を混ぜる。報告書の言葉（不備、解消、比較、進行中、指摘をもとに）を使わず、人が話す言葉に言い換える。社内の仕組みの言葉は、それをした人のひと言や動きに置き換える。',
    '- 1文に動作は1つ。手順を1文に詰めない。',
    '- ライターの仕事の癖や見方が出る1行を入れ、なぜこの人が書くのかが分かるようにする。',
    '- 同じ形の文を2回続けない。数字は3つまで。',
    '- 本文は、挨拶と結びを除いて150字から250字。',
    '- 文体ガイドが冒頭と結びの定型を定めるときは一字も変えず、冒頭は本文の最初、結びは本文の最後に置く。',
    '- 素材にある事実だけを使う。素材にない出来事、数字、せりふ、人の感情を作らない。たとえは「〜ようなものです」で結び、「たとえば」で始めない。',
    '- 感嘆符、丸括弧、見出し、箇条書き、問いかけの文を使わない。品のある「です」「ます」。1文ごとに改行し、段落の間は空行。',
    '',
    '手本（どちらも架空の会社の話。息づかいだけをまね、中身と言い回しは使わない）',
    '',
    '件名: 値切らずに、見積もりが3割下がりました',
    'コピー機の入れ替えで、いちばん安い会社でも90万円でした。',
    '',
    '電話で、ひと言だけ聞きました。',
    '',
    '10分後に届いた見積もりは、63万円です。',
    '値引きではありません。使わない機能が、27万円分入っていたのです。',
    '',
    '食べきれない定食を、毎回頼んでいたようなものでした。',
    '',
    '次の見積もりで、聞いてみてください。',
    '「この中で、なくても困らない物はどれですか」',
    '',
    '件名: 会議を半分にしたら、残業が増えました',
    '毎週1時間の会議を、30分にしました。',
    '',
    '空いた30分は、廊下で消えていました。',
    '会議の後の立ち話で、本当に大事なことを決めていたのです。',
    '',
    '閉店後の居酒屋の前で、いちばん話が弾むのと同じです。',
    '',
    '会議を短くする前に、出ている人に聞いてみてください。',
    '「この会議、終わった後に何を決めていますか」',
    '素材に署名や配信停止文がある場合だけそれらを含めてください。提示された文体ガイド、参考記事、過去回にも従い、各行について根拠資料IDと逐語引用を示してください。根拠がない行はsourceTypeをnoneにしてください。',
    '現在の本文とレビューの行コメントが与えられたときは、指摘された行だけを直し、新しい話、新しい例、2つ目の「」のひと言を足さない。',
  ].join('\n'),
  review:
    'あなたは日本語の会社メールマガジンのレビュアーです。指定された視点と指示で最新版を一行ずつ厳密に判定してください。提示された素材との事実整合性を確認し、重大度4以上はライター修正が必要です。',
} as const;
