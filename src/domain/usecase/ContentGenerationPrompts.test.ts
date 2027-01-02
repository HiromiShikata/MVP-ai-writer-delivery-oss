import { describe, expect, it } from 'vitest';
import {
  composeArticleUserPrompt,
  composeRevisionUserPrompt,
  contentSystemPrompts,
} from './ContentGenerationPrompts';

const reviewers = [
  {
    name: '読み手の得',
    viewpoint: '読者が自社の成果ではなく実務上の学びを得られるか',
    instruction:
      '成果の報告だけで終わる行を指摘する。\n読者が試せる行動を確認する。',
  },
  {
    name: '事実確認',
    viewpoint: '素材に根拠があり、誤解を生まない文章か',
    instruction: '素材にない断定を指摘する。\n数字と固有名詞を照合する。',
  },
];

const articlePrompt = {
  seriesTitle: '試験連載',
  purpose: '読者の実務に役立つ情報を届ける',
  articleCount: 2,
  writerPersona: '試験記事を書くライター',
  deliveryChannels: [{ name: '試験配信', readerDescription: '実務担当者' }],
  styleGuide: null,
  sourceMaterials: [],
  referenceArticles: [],
  plan: { episodes: [{ sequence: 1, aim: '実務の学びを紹介する' }] },
  episodeSequence: 1,
  episodeAim: '実務の学びを紹介する',
  earlierEpisodes: [],
  reviewers,
};

describe('Content generation writer prompts', () => {
  it('includes every reviewer criterion in article prompts and accepts no reviewers', () => {
    const cases = [
      { input: articlePrompt, expectedReviewers: reviewers },
      { input: { ...articlePrompt, reviewers: [] }, expectedReviewers: [] },
    ];

    for (const testCase of cases) {
      expect(() => composeArticleUserPrompt(testCase.input)).not.toThrow();
      const prompt = composeArticleUserPrompt(testCase.input);
      for (const reviewer of testCase.expectedReviewers) {
        expect(prompt).toContain(reviewer.name);
        expect(prompt).toContain(reviewer.viewpoint);
        expect(prompt).toContain(reviewer.instruction);
      }
    }
  });

  it('includes reviewer criteria and Unicode code-point body length in revision prompts', () => {
    const currentBody = '本文 😀\nhttps://example.com/path?q=1\n日本語';
    const prompt = composeRevisionUserPrompt({
      articlePrompt,
      currentTitle: '現在の件名',
      currentBody,
      reviewComments: [],
    });

    for (const reviewer of reviewers) {
      expect(prompt).toContain(reviewer.name);
      expect(prompt).toContain(reviewer.viewpoint);
      expect(prompt).toContain(reviewer.instruction);
    }
    expect(prompt).toContain('現在の本文の字数: 37字');
  });
  it('gives the article writer the letter-writing instruction and the revision limit in one system prompt', () => {
    const requiredFragments = [
      'あなたは下のライター本人です。',
      '最後の行まで読まれるメールマガジンを1通書いてください。',
      '件名は、そのまま人に話したくなる出来事か、思い込みを裏切る言い切り。',
      '28字以内。',
      '本文は、挨拶と結びを除いて150字から250字。',
      '結びの前に、読む人が明日そのまま口にできるひと言を「」で1つ渡す。',
      '素材にある事実だけを使う。',
      '素材に署名や配信停止文がある場合だけそれらを含めてください。',
      '各行について根拠資料IDと逐語引用を示してください。',
      '根拠がない行はsourceTypeをnoneにしてください。',
      '現在の本文とレビューの行コメントが与えられたときは、指摘された行だけを直し、新しい話、新しい例、2つ目の「」のひと言を足さない。',
    ];

    for (const fragment of requiredFragments) {
      expect(contentSystemPrompts.article).toContain(fragment);
    }
  });
});
