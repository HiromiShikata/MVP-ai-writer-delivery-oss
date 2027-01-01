import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { WriterReaderPanel } from './WriterReaderPanel';

const writer = {
  id: 'writer-1',
  name: '架空制作ライター',
  persona: '所属: 架空の営業部\n人柄: 丁寧で落ち着いている',
};

afterEach(() => {
  cleanup();
});

describe('WriterReaderPanel', () => {
  it('keeps the line breaks of the writer persona when it is displayed', () => {
    render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={null}
        channels={[]}
      />,
    );

    const persona = screen.getByText((content) =>
      content.startsWith('所属: 架空の営業部'),
    );
    expect(persona).toHaveStyle({ whiteSpace: 'pre-line' });
    expect(persona.textContent).toBe(writer.persona);
    expect(persona.textContent).toContain('\n');
  });

  it('marks the style guide table so the narrow layout can left-align its policy text', () => {
    const { container } = render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={{
          version: 1,
          status: 'confirmed',
          items: [
            {
              aspect: '語調',
              policy: '敬体で書く',
              quote: '展示会を取材しました。',
            },
          ],
        }}
        channels={[]}
      />,
    );

    expect(
      container.querySelector('table.ui-table.style-guide-table'),
    ).not.toBeNull();
    expect(
      screen.getByRole('cell', { name: '敬体で書く' }),
    ).toBeInTheDocument();
  });

  it('shows the style guide version and its items in one card', () => {
    const { container } = render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={{
          version: 3,
          status: 'confirmed',
          items: [
            {
              aspect: '語調',
              policy: '敬体で書く',
              quote: '展示会を取材しました。',
            },
          ],
        }}
        channels={[]}
      />,
    );

    const version = screen.getByRole('heading', { name: '版 3' });
    const table = container.querySelector('table.ui-table.style-guide-table');
    const card = version.closest('.ui-card');
    expect(table).not.toBeNull();
    expect(card).toContainElement(table as HTMLElement);
    expect(card).toContainElement(
      screen.getByRole('heading', { name: 'ライタースタイルガイド' }),
    );
    expect(container.querySelectorAll('.ui-card')).toHaveLength(3);
  });
});

describe('WriterReaderPanel style guide quote column', () => {
  it('omits the 本文の引用 column when no item has a quote', () => {
    const { container } = render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={{
          version: 1,
          status: 'confirmed',
          items: [{ aspect: '文体1', policy: '敬体で書く', quote: '' }],
        }}
        channels={[]}
      />,
    );
    const headers = Array.from(container.querySelectorAll('thead th')).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual(['項目', '方針']);
    expect(container.querySelectorAll('tbody tr td').length).toBe(2);
  });

  it('keeps the 本文の引用 column when at least one item has a quote', () => {
    const { container } = render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={{
          version: 1,
          status: 'confirmed',
          items: [
            { aspect: '文体1', policy: '敬体で書く', quote: '' },
            {
              aspect: '文体2',
              policy: '短く書く',
              quote: '展示会を取材しました。',
            },
          ],
        }}
        channels={[]}
      />,
    );
    const headers = Array.from(container.querySelectorAll('thead th')).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual(['項目', '方針', '本文の引用']);
  });
});

describe('WriterReaderPanel composition cards', () => {
  const composition = {
    subjectCandidates: [
      { rank: 1, subject: '架空の件名', impression: '架空の印象' },
    ],
    selectedSubject: '架空の件名',
    selectionReason: '7人の読者のうち6人が選び、合計21点',
    readerFeedback: {
      stoppedAt: null,
      likedLines: [],
      unneededLines: [],
      takeaway: '架空の学び',
      interestScore: 6,
      learningScore: 7,
    },
  };
  it('shows no subject or reader cards when no product revision has a record', () => {
    render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={null}
        channels={[]}
        composition={null}
        compositionRevisionNumber={null}
      />,
    );
    expect(screen.queryByText('件名の選び方')).toBeNull();
    expect(screen.queryByText('読者役の感想')).toBeNull();
  });

  it('shows the record of the revision it was given with its number', () => {
    render(
      <WriterReaderPanel
        tenantSlug="example-corp"
        writer={writer}
        styleGuide={null}
        channels={[]}
        composition={composition}
        compositionRevisionNumber={1}
      />,
    );
    expect(screen.getByText('件名の選び方')).toBeInTheDocument();
    expect(screen.getAllByText('版 1 を書いたときの記録')).toHaveLength(2);
  });
});
