import type { TotpLoginChallenge } from '../../../entity/TotpLoginChallenge';

export type TotpLoginChallengeRepository = {
  save(challenge: TotpLoginChallenge): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<TotpLoginChallenge | null>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
};
