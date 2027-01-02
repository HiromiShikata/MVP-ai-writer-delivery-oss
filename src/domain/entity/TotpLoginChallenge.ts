export type TotpLoginChallengePurpose = 'totp' | 'enrollment';

export type TotpLoginChallenge = {
  tokenHash: string;
  userId: string;
  purpose: TotpLoginChallengePurpose;
  expiresAt: string;
};

export const totpLoginChallengeValidityMilliseconds = 5 * 60 * 1000;

export const isTotpLoginChallengeExpired = (
  challenge: TotpLoginChallenge,
  nowIso: string,
): boolean => Date.parse(nowIso) >= Date.parse(challenge.expiresAt);
