import { describe, expect, it } from 'vitest';
import {
  compositionFromStages,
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
    { completed: ['plan', 'vote1', 'vote2', 'vote3', 'vote4', 'vote5', 'vote6', 'vote7'], expected: ['draft1', 'draft2', 'draft3'] },
    { completed: ['plan', 'vote1', 'vote2', 'vote3', 'vote4', 'vote5', 'vote6', 'vote7', 'draft1', 'draft2', 'draft3', 'read'], expected: ['finish'] },
    { completed: all, expected: [] },
  ])('returns the next group for $completed', ({ completed, expected, expectedLength }) => {
    const next = nextCompositionStages(new Set(completed));
    if (expected) expect(next).toEqual(expected);
    if (expectedLength) expect(next).toHaveLength(expectedLength);
  });

  it('runs only the missing members of a partly finished group', () => {
    expect(nextCompositionStages(new Set(['plan', 'vote1', 'vote3']))).toEqual(
      ['vote2', 'vote4', 'vote5', 'vote6', 'vote7'],
    );
  });
});

describe('displayOrder', () => {
  it.each([
    { count: 3, readerIndex: 0 },
    { count: 10, readerIndex: 4 },
    { count: 15, readerIndex: 6 },
  ])('is a permutation for $count items and reader $readerIndex', ({ count, readerIndex }) => {
    expect([...displayOrder(count, readerIndex)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: count }, (_, index) => index),
    );
  });

  it('gives different readers different orders', () => {
    expect(displayOrder(15, 0)).not.toEqual(displayOrder(15, 1));
  });
});

describe('rankSubjects and rankLearnings', () => {
  const vote = (readerIndex: number, subjects: number[], learnings: number[]): VoteRecord => ({
    readerIndex,
    output: {
      subjects: subjects.map((number) => ({ number, impression: `impression of ${number}` })),
      learnings: learnings.map((number) => ({ number })),
    },
  });
  // With readerIndex 0 the display order is a fixed permutation; map display numbers to original indices.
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
  const line = (lineNumber: number, text: string, sourceType: GroundingLine['sourceType'] = 'sourceMaterial'): GroundingLine => ({
    lineNumber,
    text,
    sourceType,
    sourceId: sourceType === 'none' ? null : 'material-1',
    quote: sourceType === 'none' ? '' : text,
  });
  it.each([
    {
      name: 'keeps evidence when every grounding line matches the body',
      grounding: [line(1, 'first line'), line(2, 'second line', 'none'), line(3, 'third line')],
      expected: ['sourceMaterial', 'none', 'sourceMaterial'],
    },
    {
      name: 'marks a line none when the grounding text differs from the body',
      grounding: [line(1, 'first line'), line(2, 'rewritten line'), line(3, 'third line')],
      expected: ['sourceMaterial', 'none', 'sourceMaterial'],
    },
    { name: 'marks every line none when no grounding line is returned', grounding: [], expected: ['none', 'none', 'none'] },
  ])('$name', ({ grounding, expected }) => {
    expect(reconcileLineEvidences(body, grounding).map((item) => item.sourceType)).toEqual(expected);
  });
});

describe('compositionFromStages', () => {
  const votes = Object.fromEntries(
    ['vote1', 'vote2', 'vote3', 'vote4', 'vote5', 'vote6', 'vote7'].map((stage) => [
      stage,
      { subjects: [{ number: 1, impression: 'first impression' }], learnings: [{ number: 1 }] },
    ]),
  );
  const reading = {
    readings: [
      { draft: 1, stoppedAt: null, likedLines: ['x'], unneededLines: [], snagPhrases: [], takeaway: 't1', interestScore: 3, learningScore: 4 },
      { draft: 2, stoppedAt: 'stop', likedLines: [], unneededLines: ['y'], snagPhrases: [], takeaway: 't2', interestScore: 7, learningScore: 8 },
    ],
    bestDraft: 2,
    improvements: ['a'],
  };
  it.each([
    { name: 'returns null without saved stages', outputs: {}, expected: null },
    { name: 'returns null while votes are incomplete', outputs: { plan, vote1: votes.vote1, read: reading }, expected: null },
    {
      name: 'maps the ranked subjects, the reason and the best draft reading',
      outputs: { plan, ...votes, read: reading },
      expected: {
        subjectCandidates: expect.arrayContaining([
          expect.objectContaining({ rank: 1, impression: 'first impression' }),
        ]),
        selectedSubject: expect.any(String),
        selectionReason: expect.stringMatching(/^\d+人の読者が選び、合計\d+点。読者の一言: first impression$/),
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
