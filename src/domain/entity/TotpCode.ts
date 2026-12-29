import type { HmacSha1 } from '../usecase/adapter-interface/HmacSha1';

export const totpStepMilliseconds = 30000;
export const totpDigitCount = 6;
const sixDigitPattern = /^\d{6}$/;

export const totpStepAt = (epochMilliseconds: number): number =>
  Math.floor(epochMilliseconds / totpStepMilliseconds);

export const isSixDigitCode = (value: string): boolean =>
  sixDigitPattern.test(value);

export const totpCodeForStep = async (
  secret: Uint8Array,
  step: number,
  hmacSha1: HmacSha1,
): Promise<string> => {
  const counter = new Uint8Array(8);
  const view = new DataView(counter.buffer);
  view.setUint32(0, Math.floor(step / 0x100000000));
  view.setUint32(4, step >>> 0);
  const digest = await hmacSha1(secret, counter);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return String(binary % 10 ** totpDigitCount).padStart(totpDigitCount, '0');
};

export const matchTotpCodeStep = async (
  secret: Uint8Array,
  code: string,
  currentStep: number,
  hmacSha1: HmacSha1,
): Promise<number | null> => {
  if (!isSixDigitCode(code)) return null;
  for (const candidateStep of [currentStep, currentStep - 1])
    if ((await totpCodeForStep(secret, candidateStep, hmacSha1)) === code)
      return candidateStep;
  return null;
};
