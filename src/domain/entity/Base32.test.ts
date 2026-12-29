import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode } from './Base32';

const text = (value: string) => new TextEncoder().encode(value);

describe('base32Encode uses RFC 4648 vectors without padding', () => {
  it.each([
    { input: '', output: '' },
    { input: 'f', output: 'MY' },
    { input: 'fo', output: 'MZXQ' },
    { input: 'foo', output: 'MZXW6' },
    { input: 'foob', output: 'MZXW6YQ' },
    { input: 'fooba', output: 'MZXW6YTB' },
    { input: 'foobar', output: 'MZXW6YTBOI' },
  ])('encodes "$input" as "$output"', ({ input, output }) => {
    expect(base32Encode(text(input))).toBe(output);
  });
});

describe('base32Decode reverses base32Encode', () => {
  it.each(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'])(
    'round-trips "%s"',
    (input) => {
      expect(base32Decode(base32Encode(text(input)))).toEqual(text(input));
    },
  );

  it.each(['MZXW6YT1', 'mzxw6', 'MZXW6YTB!'])(
    'returns null for the invalid input "%s"',
    (input) => {
      expect(base32Decode(input)).toBeNull();
    },
  );
});
