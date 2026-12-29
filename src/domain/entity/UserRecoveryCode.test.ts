import { describe, expect, it } from 'vitest';
import { webCryptoRandomBytes } from '../../adapter/crypto/webCryptoRandomBytes';
import {
  generateRecoveryCodePlaintexts,
  normalizeRecoveryCode,
  recoveryCodeCount,
} from './UserRecoveryCode';

describe('normalizeRecoveryCode', () => {
  it.each([
    {
      input: 'abcdefghijklmnopqrstuvwxyz',
      output: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    },
    { input: 'ABCD-EFGH IJKL', output: 'ABCDEFGHIJKL' },
    { input: '  abcd\tefgh  ', output: 'ABCDEFGH' },
  ])('normalizes "$input" to "$output"', ({ input, output }) => {
    expect(normalizeRecoveryCode(input)).toBe(output);
  });
});

describe('generateRecoveryCodePlaintexts', () => {
  it('generates ten distinct 128-bit codes in Base32 form', () => {
    const codes = generateRecoveryCodePlaintexts(webCryptoRandomBytes);
    expect(codes).toHaveLength(recoveryCodeCount);
    expect(recoveryCodeCount).toBe(10);
    expect(new Set(codes).size).toBe(recoveryCodeCount);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-7]{26}$/);
  });

  it('takes 16 random bytes per code', () => {
    const requested: number[] = [];
    generateRecoveryCodePlaintexts((length) => {
      requested.push(length);
      return webCryptoRandomBytes(length);
    });
    expect(requested).toEqual(Array(recoveryCodeCount).fill(16));
  });
});
