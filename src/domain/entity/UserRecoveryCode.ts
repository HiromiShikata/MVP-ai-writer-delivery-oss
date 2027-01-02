import type { RandomBytes } from '../usecase/adapter-interface/RandomBytes';
import { base32Encode } from './Base32';

export type UserRecoveryCode = {
  id: string;
  userId: string;
  codeHash: string;
  createdAt: string;
  usedAt: string | null;
};

export const recoveryCodeCount = 10;
export const recoveryCodeByteLength = 16;
export const recoveryCodeFormat = /^[A-Z2-7]{26}$/;

export const normalizeRecoveryCode = (input: string): string =>
  input.replace(/[\s-]/g, '').toUpperCase();

export const generateRecoveryCodePlaintexts = (
  randomBytes: RandomBytes,
): string[] =>
  Array.from({ length: recoveryCodeCount }, () =>
    base32Encode(randomBytes(recoveryCodeByteLength)),
  );
