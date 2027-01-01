import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WriterFeedbackCard,
  WriterSubjectCard,
} from './WriterCompositionCards';

afterEach(() => {
  cleanup();
});

const candidates = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    rank: index + 1,
    subject: `件名 ${index + 1}`,
    impression: `印象 ${index + 1}`,
  }));

describe('WriterSubjectCard', () => {
  it('shows the first five candidates and keeps the rest behind a disclosure', () => {
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={candidates(15)}
        selectedSubject="件名 2"
        selectionReason="理由"
        revisionNumber={1}
      />,
    );
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(
      within(details as HTMLElement).getByText('残り 10 件を見る'),
    ).toBeTruthy();
    const visibleItems = container.querySelectorAll(
      '.writer-subject-list > li',
    );
    expect(visibleItems.length).toBe(5);
    const hiddenItems = container.querySelectorAll('details > ol > li');
    expect(hiddenItems.length).toBe(10);
  });

  it('marks the selected subject with its label and shows the selection reason', () => {
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={candidates(3)}
        selectedSubject="件名 2"
        selectionReason="読者に合うため"
        revisionNumber={1}
      />,
    );
    const selected = container.querySelector('.writer-subject-selected');
    expect(selected?.textContent).toContain('件名 2');
    expect(selected?.textContent).toContain('選んだ件名');
    expect(screen.getByText('読者に合うため')).toBeTruthy();
    expect(screen.queryByText(/選んだ件名: /)).toBeNull();
    expect(selected?.querySelector('.badge')).toHaveStyle({
      marginLeft: '8px',
    });
    expect(selected?.querySelector('.badge')).toHaveStyle({
      whiteSpace: 'nowrap',
    });
    expect(container.querySelector('details')).toBeNull();
  });

  it('marks the drafted subject when it is not the first candidate', () => {
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={candidates(3)}
        selectedSubject="件名 3"
        selectionReason="理由"
        revisionNumber={2}
      />,
    );
    const selected = container.querySelector('.writer-subject-selected');
    expect(selected?.textContent).toContain('件名 3');
    expect(container.querySelector('li[value="1"]')?.className).not.toContain(
      'writer-subject-selected',
    );
  });

  it('shows the finished subject when finishing changed the drafted subject', () => {
    render(
      <WriterSubjectCard
        subjectCandidates={candidates(3)}
        selectedSubject="件名 2"
        finishedSubject="仕上げた件名"
        selectionReason="理由"
        revisionNumber={1}
      />,
    );
    expect(screen.getByText('仕上げた後の件名: 仕上げた件名')).toBeTruthy();
  });

  it('hides the finished subject line when finishing kept the drafted subject', () => {
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={candidates(3)}
        selectedSubject="件名 2"
        finishedSubject={null}
        selectionReason="理由"
        revisionNumber={1}
      />,
    );
    expect(container.querySelector('.writer-finished-subject')).toBeNull();
  });

  it('keeps a long subject inside the card without horizontal overflow', () => {
    const long = 'あ'.repeat(200);
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={[{ rank: 1, subject: long, impression: long }]}
        selectedSubject={long}
        selectionReason={long}
        revisionNumber={1}
      />,
    );
    const item = container.querySelector('.writer-subject-list > li');
    expect(item?.getAttribute('style')).toContain('overflow-wrap: anywhere');
  });
});

describe('WriterSubjectCard item spacing', () => {
  it('separates each item by 16px and shows the title at medium weight over a muted comment', () => {
    const { container } = render(
      <WriterSubjectCard
        subjectCandidates={candidates(2)}
        selectedSubject="件名 1"
        selectionReason="理由"
        revisionNumber={1}
      />,
    );
    const item = container.querySelector('.writer-subject-list > li');
    expect(item).toHaveStyle({ marginBottom: '16px' });
    expect(item?.querySelector('span')).toHaveStyle({ fontWeight: '500' });
    expect(item?.querySelector('div')).toHaveStyle({ color: '#555' });
  });
});

describe('WriterFeedbackCard', () => {
  it('shows the stop point as 最後まで読んだ when the reader read to the end', () => {
    render(
      <WriterFeedbackCard
        readerFeedback={{
          stoppedAt: null,
          likedLines: [],
          unneededLines: [],
          takeaway: '学び',
          interestScore: 8,
          learningScore: 5,
        }}
        revisionNumber={1}
      />,
    );
    expect(screen.getByText('最後まで読んだ')).toBeTruthy();
    expect(screen.getByText('面白さ 8 / 10 ｜ 学び 5 / 10')).toBeTruthy();
  });

  it('shows the stopped sentence and the liked and unneeded lines', () => {
    render(
      <WriterFeedbackCard
        readerFeedback={{
          stoppedAt: 'ここでやめた文',
          likedLines: ['良い文'],
          unneededLines: ['削る文'],
          takeaway: '持ち帰り',
          interestScore: 3,
          learningScore: 4,
        }}
        revisionNumber={1}
      />,
    );
    expect(screen.getByText('ここでやめた文')).toBeTruthy();
    expect(screen.getByText('良い文')).toBeTruthy();
    expect(screen.getByText('削る文')).toBeTruthy();
  });
});

describe('composition record label', () => {
  it('names the revision that the subject choice and the reader feedback were written for', () => {
    render(
      <>
        <WriterSubjectCard
          subjectCandidates={[
            { rank: 1, subject: '架空の件名', impression: '架空の印象' },
          ]}
          selectedSubject="架空の件名"
          selectionReason="7人の読者のうち6人が選び、合計21点"
          revisionNumber={3}
        />
        <WriterFeedbackCard
          readerFeedback={{
            stoppedAt: null,
            likedLines: [],
            unneededLines: [],
            takeaway: '架空の学び',
            interestScore: 6,
            learningScore: 7,
          }}
          revisionNumber={3}
        />
      </>,
    );
    expect(screen.getAllByText('版 3 を書いたときの記録')).toHaveLength(2);
  });
});
