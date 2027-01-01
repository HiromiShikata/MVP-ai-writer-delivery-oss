import type { Meta, StoryObj } from '@storybook/react';
import {
  WriterFeedbackCard,
  WriterSubjectCard,
  type WriterComposition,
} from './WriterCompositionCards';

const composition: WriterComposition = {
  subjectCandidates: [
    {
      rank: 1,
      subject: '会場で見つけた三つの工夫',
      impression: '具体的で中身が想像できる',
    },
    {
      rank: 2,
      subject: '展示会に行けなかった人へ',
      impression: '読む相手がはっきりしている',
    },
    {
      rank: 3,
      subject: '失敗から学んだこと',
      impression: '結論が見えず続きを読みたくなる',
    },
    { rank: 4, subject: '一日で回った記録', impression: '時間の流れが分かる' },
    {
      rank: 5,
      subject: '次の展示会への準備',
      impression: '先の話で関心が薄い',
    },
    {
      rank: 6,
      subject: '受付で聞かれたこと',
      impression: '短く、場面が見える',
    },
  ],
  selectedSubject: '会場で見つけた三つの工夫',
  selectionReason:
    '具体的な中身が名前から分かり、読者が最後まで読む理由になるため。',
  readerFeedback: {
    stoppedAt: null,
    likedLines: ['ブースの前で足が止まった。'],
    unneededLines: ['会場の広さについての説明。'],
    takeaway: '場面から入ると読み進められる。',
    interestScore: 7,
    learningScore: 6,
  },
};

const fifteenCandidates = Array.from({ length: 15 }, (_, index) => ({
  rank: index + 1,
  subject: `候補の件名 ${index + 1}`,
  impression: `印象の説明 ${index + 1}`,
}));

const longText =
  '会場の入口で配られた資料の表紙に書かれていた一文が、帰りの電車の中でもずっと頭から離れなかったという、とても長い説明の文章が続いて、改行のない一続きの文字列としてどこまでも続く場合でも、画面の幅の中に収まり横にはみ出さないことを確かめるための例文です';

const meta = {
  title: '共有/ライターの構成',
  component: WriterSubjectCard,
  args: {
    subjectCandidates: composition.subjectCandidates,
    selectedSubject: composition.selectedSubject,
    selectionReason: composition.selectionReason,
    revisionNumber: 1,
  },
} satisfies Meta<typeof WriterSubjectCard>;
export default meta;

type Story = StoryObj<typeof meta>;

export const SubjectCandidates: Story = {};

export const FifteenCandidates: Story = {
  args: {
    subjectCandidates: fifteenCandidates,
    selectedSubject: '候補の件名 9',
  },
};

export const LongText: Story = {
  args: {
    subjectCandidates: [{ rank: 1, subject: longText, impression: longText }],
    selectedSubject: longText,
    selectionReason: longText,
  },
};

export const ReaderFeedback: StoryObj<typeof WriterFeedbackCard> = {
  render: () => (
    <WriterFeedbackCard
      readerFeedback={composition.readerFeedback}
      revisionNumber={1}
    />
  ),
};

export const ReaderFeedbackLongText: StoryObj<typeof WriterFeedbackCard> = {
  render: () => (
    <WriterFeedbackCard
      readerFeedback={{
        stoppedAt: longText,
        likedLines: [longText],
        unneededLines: [],
        takeaway: longText,
        interestScore: 10,
        learningScore: 1,
      }}
      revisionNumber={1}
    />
  ),
};
