import { describe, expect, it } from 'vitest';
import {
  compositionFromStages,
  compositionSchemas,
  draftWithInputSubject,
  draftStageOf,
  requireStageOutput,
  compositionStageGroups,
  displayOrder,
  nextCompositionStages,
  rankLearnings,
  rankSubjects,
  reconcileLineEvidences,
  type GroundingLine,
  type PlanOutput,
  type VoteRecord,
} from './ArticleComposition';

const plan: PlanOutput = {
  subjectIdeas: ['subject A', 'subject B', 'subject C'],
  learnings: ['learning A', 'learning B'],
  readers: [],
  top: [],
};

describe('nextCompositionStages', () => {
  const all = compositionStageGroups.flat();
  it.each([
    { completed: [], expected: ['plan'] },
    { completed: ['plan'], expectedLength: 7 },
    {
      completed: [
        'plan',
        'vote1',
        'vote2',
        'vote3',
        'vote4',
        'vote5',
        'vote6',
        'vote7',
      ],
      expected: ['draft1', 'draft2', 'draft3'],
    },
    {
      completed: [
        'plan',
        'vote1',
        'vote2',
        'vote3',
        'vote4',
        'vote5',
        'vote6',
        'vote7',
        'draft1',
        'draft2',
        'draft3',
        'read',
      ],
      expected: ['finish'],
    },
    { completed: all, expected: [] },
  ])(
    'returns the next group for $completed',
    ({ completed, expected, expectedLength }) => {
      const next = nextCompositionStages(new Set(completed));
      if (expected) expect(next).toEqual(expected);
      if (expectedLength) expect(next).toHaveLength(expectedLength);
    },
  );

  it('runs only the missing members of a partly finished group', () => {
    expect(nextCompositionStages(new Set(['plan', 'vote1', 'vote3']))).toEqual([
      'vote2',
      'vote4',
      'vote5',
      'vote6',
      'vote7',
    ]);
  });
});

describe('displayOrder', () => {
  it.each([
    { count: 3, readerIndex: 0 },
    { count: 10, readerIndex: 4 },
    { count: 15, readerIndex: 6 },
  ])(
    'is a permutation for $count items and reader $readerIndex',
    ({ count, readerIndex }) => {
      expect(
        [...displayOrder(count, readerIndex)].sort((a, b) => a - b),
      ).toEqual(Array.from({ length: count }, (_, index) => index));
    },
  );

  it('gives different readers different orders', () => {
    expect(displayOrder(15, 0)).not.toEqual(displayOrder(15, 1));
  });
});

describe('rankSubjects and rankLearnings', () => {
  const vote = (
    readerIndex: number,
    subjects: number[],
    learnings: number[],
  ): VoteRecord => ({
    readerIndex,
    output: {
      subjects: subjects.map((number) => ({
        number,
        impression: `impression of ${number}`,
      })),
      learnings: learnings.map((number) => ({ number })),
    },
  });
  const indexOf = (readerIndex: number, count: number, displayNumber: number) =>
    displayOrder(count, readerIndex)[displayNumber - 1];

  it('adds 4,3,2,1 points to subjects in the order the reader listed them', () => {
    const votes = [vote(0, [1, 2, 3, 1].slice(0, 3), [])];
    const ranked = rankSubjects(plan, votes);
    expect(ranked.map((item) => [item.points, item.voters])).toEqual([
      [4, 1],
      [3, 1],
      [2, 1],
    ]);
    expect(ranked[0]?.subjectIndex).toBe(indexOf(0, 3, 1));
  });

  it('sums points across readers and ranks by points then by original order', () => {
    const votes = [vote(0, [1], []), vote(1, [1], []), vote(2, [2], [])];
    const ranked = rankSubjects(plan, votes);
    expect(ranked[0]?.points).toBe(8);
    expect(ranked[0]?.voters).toBe(2);
    expect(ranked[0]?.impression).toBe('impression of 1');
  });

  it.each([
    { name: 'learnings get 3,2,1 points', learnings: [1, 2], expected: [3, 2] },
    { name: 'a single learning gets 3 points', learnings: [2], expected: [3] },
  ])('$name', ({ learnings, expected }) => {
    const ranked = rankLearnings(plan, [vote(0, [], learnings)]);
    expect(ranked.map((item) => item.points)).toEqual(expected);
  });

  it('throws when a reader picks more than four subjects', () => {
    expect(() => rankSubjects(plan, [vote(0, [1, 2, 3, 1, 2], [])])).toThrow();
  });
});

describe('reconcileLineEvidences', () => {
  const body = 'first line\nsecond line\nthird line';
  const line = (
    lineNumber: number,
    text: string,
    sourceType: GroundingLine['sourceType'] = 'sourceMaterial',
  ): GroundingLine => ({
    lineNumber,
    text,
    sourceType,
    sourceId: sourceType === 'none' ? null : 'material-1',
    quote: sourceType === 'none' ? '' : text,
  });
  it.each([
    {
      name: 'keeps evidence when every grounding line matches the body',
      grounding: [
        line(1, 'first line'),
        line(2, 'second line', 'none'),
        line(3, 'third line'),
      ],
      expected: ['sourceMaterial', 'none', 'sourceMaterial'],
    },
    {
      name: 'marks a line none when the grounding text differs from the body',
      grounding: [
        line(1, 'first line'),
        line(2, 'rewritten line'),
        line(3, 'third line'),
      ],
      expected: ['sourceMaterial', 'none', 'sourceMaterial'],
    },
    {
      name: 'marks every line none when no grounding line is returned',
      grounding: [],
      expected: ['none', 'none', 'none'],
    },
  ])('$name', ({ grounding, expected }) => {
    expect(
      reconcileLineEvidences(body, grounding).map((item) => item.sourceType),
    ).toEqual(expected);
  });
});

describe('compositionFromStages', () => {
  const votes = Object.fromEntries(
    ['vote1', 'vote2', 'vote3', 'vote4', 'vote5', 'vote6', 'vote7'].map(
      (stage) => [
        stage,
        {
          subjects: [{ number: 1, impression: 'first impression' }],
          learnings: [{ number: 1 }],
        },
      ],
    ),
  );
  const reading = {
    readings: [
      {
        draft: 1,
        stoppedAt: null,
        likedLines: ['x'],
        unneededLines: [],
        snagPhrases: [],
        takeaway: 't1',
        interestScore: 3,
        learningScore: 4,
      },
      {
        draft: 2,
        stoppedAt: 'stop',
        likedLines: [],
        unneededLines: ['y'],
        snagPhrases: [],
        takeaway: 't2',
        interestScore: 7,
        learningScore: 8,
      },
    ],
    bestDraft: 2,
    improvements: ['a'],
  };
  it.each([
    { name: 'returns null without saved stages', outputs: {}, expected: null },
    {
      name: 'returns null while votes are incomplete',
      outputs: { plan, vote1: votes.vote1, read: reading },
      expected: null,
    },
    {
      name: 'maps the ranked subjects, the reason and the best draft reading',
      outputs: {
        plan,
        ...votes,
        read: reading,
        draft2: { subject: 'subject B', body: 'body' },
      },
      expected: {
        subjectCandidates: expect.arrayContaining([
          expect.objectContaining({ rank: 1, impression: 'first impression' }),
        ]),
        selectedSubject: 'subject B',
        finishedSubject: null,
        selectionReason: expect.stringMatching(
          /^7人の読者のうち\d+人が選び、合計\d+点。下書き3本の通し読みで、この件名の下書きが選ばれた。$/,
        ),
        readerFeedback: {
          stoppedAt: 'stop',
          likedLines: [],
          unneededLines: ['y'],
          takeaway: 't2',
          interestScore: 7,
          learningScore: 8,
        },
      },
    },
  ])('$name', ({ outputs, expected }) => {
    expect(compositionFromStages(outputs)).toEqual(expected);
  });
});

describe('compositionFromStages subject selection', () => {
  const allReaders = [
    'vote1',
    'vote2',
    'vote3',
    'vote4',
    'vote5',
    'vote6',
    'vote7',
  ];
  const both = {
    subjects: [
      { number: 1, impression: 'A first' },
      { number: 2, impression: 'B second' },
    ],
    learnings: [{ number: 1 }],
  };
  const votes = Object.fromEntries(allReaders.map((stage) => [stage, both]));
  const readingFor = (bestDraft: number) => ({
    readings: [1, 2, 3].map((draft) => ({
      draft,
      stoppedAt: null,
      likedLines: [],
      unneededLines: [],
      snagPhrases: [],
      takeaway: 't',
      interestScore: 1,
      learningScore: 1,
    })),
    bestDraft,
    improvements: [],
  });
  const draft = (subject: string) => ({ subject, body: 'body' });
  const base = { plan, ...votes };
  const voteRecords = allReaders.map((stage, readerIndex) => ({
    readerIndex,
    output: both,
  }));
  const tallyOf = (subject: string) => {
    const item = rankSubjects(plan, voteRecords).find(
      (ranked) => ranked.subject === subject,
    );
    return `7人の読者のうち${item?.voters}人が選び、合計${item?.points}点`;
  };
  const topSubject = rankSubjects(plan, voteRecords)[0]?.subject;

  it('marks the subject of the drafted piece when it is not the top vote', () => {
    const result = compositionFromStages({
      ...base,
      read: readingFor(2),
      draft2: draft('subject B'),
    });
    expect(result?.selectedSubject).toBe('subject B');
    expect(result?.finishedSubject).toBeNull();
    expect(topSubject).toBe('subject A');
    expect(result?.selectionReason).toBe(
      `${tallyOf('subject B')}。下書き3本の通し読みで、この件名の下書きが選ばれた。`,
    );
  });

  it('keeps the top-voted subject and a reason without the extra sentence when the drafted piece is the top', () => {
    const result = compositionFromStages({
      ...base,
      read: readingFor(1),
      draft1: draft('subject A'),
    });
    expect(result?.selectedSubject).toBe('subject A');
    expect(topSubject).toBe('subject A');
    expect(result?.selectionReason).toBe(tallyOf('subject A'));
  });

  it('shows the finished title when finishing changed the drafted subject', () => {
    const result = compositionFromStages({
      ...base,
      read: readingFor(1),
      draft1: draft('subject A'),
      finish: { title: 'finished title', body: 'body' },
    });
    expect(result?.selectedSubject).toBe('subject A');
    expect(result?.finishedSubject).toBe('finished title');
    expect(result?.subjectCandidates[0]?.subject).toBe('subject A');
  });

  it('marks the top subject and shows the finished title for a revision whose stored draft subject matches no candidate', () => {
    const result = compositionFromStages({
      ...base,
      read: readingFor(1),
      draft1: draft('a subject the candidates never had'),
      finish: { title: 'finished title', body: 'body' },
    });
    expect(result?.selectedSubject).toBe('subject A');
    expect(result?.selectionReason).toBe(tallyOf('subject A'));
    expect(result?.finishedSubject).toBe('finished title');
  });

  it('leaves the finished subject empty when finishing kept the drafted subject', () => {
    const result = compositionFromStages({
      ...base,
      read: readingFor(1),
      draft1: draft('subject A'),
      finish: { title: 'subject A', body: 'body' },
    });
    expect(result?.finishedSubject).toBeNull();
  });

  it('returns null when the drafted piece the reading chose is not saved', () => {
    expect(
      compositionFromStages({
        ...base,
        read: readingFor(3),
        draft1: draft('subject A'),
      }),
    ).toBeNull();
  });
});

describe('vote and stage guards', () => {
  const voteOf = (subjects: number[], learnings: number[]): VoteRecord => ({
    readerIndex: 0,
    output: {
      subjects: subjects.map((number) => ({ number, impression: 'i' })),
      learnings: learnings.map((number) => ({ number })),
    },
  });
  it.each([
    {
      name: 'five subjects',
      vote: voteOf([1, 2, 3, 4, 5], []),
      rank: 'subjects',
    },
    {
      name: 'a subject number outside the list',
      vote: voteOf([9], []),
      rank: 'subjects',
    },
    {
      name: 'the same subject twice',
      vote: voteOf([1, 1], []),
      rank: 'subjects',
    },
    {
      name: 'four learnings',
      vote: voteOf([], [1, 2, 3, 1]),
      rank: 'learnings',
    },
    {
      name: 'a learning number outside the list',
      vote: voteOf([], [9]),
      rank: 'learnings',
    },
    {
      name: 'the same learning twice',
      vote: voteOf([], [2, 2]),
      rank: 'learnings',
    },
  ])('rejects $name', ({ vote, rank }) => {
    const rankFn = rank === 'subjects' ? rankSubjects : rankLearnings;
    expect(() => rankFn(plan, [vote])).toThrow();
  });

  it('throws when the votes for the draft subject are missing', () => {
    expect(() =>
      draftWithInputSubject({ subject: 'x', body: 'b' }, { plan }),
    ).toThrow();
  });

  it('saves the draft under the subject the code chose, whatever the model wrote', () => {
    const voteRecords: VoteRecord[] = [1, 2, 3, 4, 5, 6, 7].map(
      (number, readerIndex) => ({
        readerIndex,
        output: {
          subjects: [{ number: (number % 3) + 1, impression: 'i' }],
          learnings: [{ number: 1 }],
        },
      }),
    );
    const outputs = {
      plan,
      ...Object.fromEntries(
        voteRecords.map((record) => [
          `vote${record.readerIndex + 1}`,
          record.output,
        ]),
      ),
    };
    const expected = rankSubjects(plan, voteRecords)[0]?.subject;
    expect(expected).toBeTruthy();
    expect(
      draftWithInputSubject(
        { subject: 'model wrote something else', body: 'b' },
        outputs,
      ),
    ).toEqual({ subject: expected, body: 'b' });
  });

  it('ranks no learning when the vote picks none, so finishing can refuse it', () => {
    expect(
      rankLearnings(plan, [
        {
          readerIndex: 0,
          output: { subjects: [{ number: 1, impression: 'i' }], learnings: [] },
        },
      ])[0],
    ).toBeUndefined();
  });

  it('requires at least one learning and one subject in the vote schema', () => {
    const schema = compositionSchemas.vote1.jsonSchema as {
      properties: {
        subjects: { minItems: number };
        learnings: { minItems: number };
      };
    };
    expect(schema.properties.learnings.minItems).toBe(1);
    expect(schema.properties.subjects.minItems).toBe(1);
  });

  it.each([
    { bestDraft: 1, expected: 'draft1' },
    { bestDraft: 3, expected: 'draft3' },
    { bestDraft: 0, expected: null },
    { bestDraft: 4, expected: null },
  ])('maps bestDraft $bestDraft to $expected', ({ bestDraft, expected }) => {
    const reading = { readings: [], bestDraft, improvements: [] };
    if (expected) expect(draftStageOf(reading)).toBe(expected);
    else expect(() => draftStageOf(reading)).toThrow();
  });

  it('throws when a stage has no saved output', () => {
    expect(() => requireStageOutput({}, 'read')).toThrow(
      'composition stage read has no saved output',
    );
    expect(requireStageOutput({ read: 1 }, 'read')).toBe(1);
  });
});
