import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TotpCodeField } from './TotpCodeField';

afterEach(() => {
  cleanup();
});

describe('TotpCodeField', () => {
  it('is labelled and tells the browser to offer one-time codes', () => {
    render(<TotpCodeField label="認証コード" value="" onChange={vi.fn()} />);
    const input = screen.getByLabelText('認証コード');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('inputmode')).toBe('numeric');
  });

  it.each([
    { typed: '12a34', expected: '1234' },
    { typed: '123 456', expected: '123456' },
    { typed: '1234567890', expected: '123456' },
    { typed: '', expected: '' },
  ])('keeps only up to six digits from "$typed"', ({ typed, expected }) => {
    const onChange = vi.fn();
    render(
      <TotpCodeField label="認証コード" value="123" onChange={onChange} />,
    );
    fireEvent.change(screen.getByLabelText('認証コード'), {
      target: { value: typed },
    });
    expect(onChange).toHaveBeenLastCalledWith(expected);
  });
});
