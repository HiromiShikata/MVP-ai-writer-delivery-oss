import { describe, expect, it } from 'vitest';
import { recoveryCodesText } from './recoveryCodeText';

describe('recoveryCodesText', () => {
  it.each([
    { codes: [], expected: '' },
    { codes: ['AAAA'], expected: 'AAAA\n' },
    { codes: ['AAAA', 'BBBB'], expected: 'AAAA\nBBBB\n' },
  ])('renders $codes as $expected', ({ codes, expected }) => {
    expect(recoveryCodesText(codes)).toBe(expected);
  });
});
