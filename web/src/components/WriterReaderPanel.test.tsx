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
});
