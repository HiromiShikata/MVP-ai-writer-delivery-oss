import { describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from '../../adapter/crypto/webCryptoHmacSha1';
import { matchTotpCodeStep, totpCodeForStep, totpStepAt } from './TotpCode';

const rfc6238Secret = new TextEncoder().encode('12345678901234567890');

describe('RFC 6238 SHA-1 test vectors truncated to six digits', () => {
  const vectors: { unixSeconds: number; code: string }[] = [
    { unixSeconds: 59, code: '287082' },
    { unixSeconds: 1111111109, code: '081804' },
    { unixSeconds: 1111111111, code: '050471' },
    { unixSeconds: 1234567890, code: '005924' },
    { unixSeconds: 2000000000, code: '279037' },
    { unixSeconds: 20000000000, code: '353130' },
  ];

  it.each(vectors)(
    'produces $code at unix time $unixSeconds',
    async ({ unixSeconds, code }) => {
      const step = totpStepAt(unixSeconds * 1000);
      expect(
        await totpCodeForStep(rfc6238Secret, step, webCryptoHmacSha1),
      ).toBe(code);
    },
  );
});

describe('totpStepAt', () => {
  it.each([
    { epochMilliseconds: 0, step: 0 },
    { epochMilliseconds: 29999, step: 0 },
    { epochMilliseconds: 30000, step: 1 },
    { epochMilliseconds: 59000, step: 1 },
    { epochMilliseconds: 1798761600000, step: 59958720 },
  ])(
    'maps $epochMilliseconds ms to step $step',
    ({ epochMilliseconds, step }) => {
      expect(totpStepAt(epochMilliseconds)).toBe(step);
    },
  );
});

describe('matchTotpCodeStep accepts the current step and at most one previous step', () => {
  const currentStep = totpStepAt(1111111111 * 1000);
  const cases: { label: string; step: number; expected: number | null }[] = [
    { label: 'current step', step: currentStep, expected: currentStep },
    {
      label: 'exactly the previous step',
      step: currentStep - 1,
      expected: currentStep - 1,
    },
    { label: 'two steps back', step: currentStep - 2, expected: null },
    { label: 'a future step', step: currentStep + 1, expected: null },
  ];

  it.each(cases)('$label', async ({ step, expected }) => {
    const code = await totpCodeForStep(rfc6238Secret, step, webCryptoHmacSha1);
    expect(
      await matchTotpCodeStep(
        rfc6238Secret,
        code,
        currentStep,
        webCryptoHmacSha1,
      ),
    ).toBe(expected);
  });

  it('returns the same step for repeated presentations of one code within its step', async () => {
    const code = await totpCodeForStep(
      rfc6238Secret,
      currentStep,
      webCryptoHmacSha1,
    );
    const first = await matchTotpCodeStep(
      rfc6238Secret,
      code,
      currentStep,
      webCryptoHmacSha1,
    );
    const second = await matchTotpCodeStep(
      rfc6238Secret,
      code,
      currentStep,
      webCryptoHmacSha1,
    );
    expect([first, second]).toEqual([currentStep, currentStep]);
  });

  it('rejects a code that is not six digits', async () => {
    expect(
      await matchTotpCodeStep(
        rfc6238Secret,
        '12345',
        currentStep,
        webCryptoHmacSha1,
      ),
    ).toBeNull();
  });
});
