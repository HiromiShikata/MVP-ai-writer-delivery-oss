import {
  totpLoginChallengeValidityMilliseconds,
  type TotpLoginChallengePurpose,
} from '../entity/TotpLoginChallenge';
import type { Clock } from './adapter-interface/Clock';
import type { TotpLoginChallengeRepository } from './adapter-interface/repository/TotpLoginChallengeRepository';

export type TotpLoginChallengeCreateDependencies = {
  challengeRepository: TotpLoginChallengeRepository;
  digestToken: (value: string) => Promise<string>;
  createToken: () => string;
  clock: Clock;
};

export const totpLoginChallengeCreate = async (
  dependencies: TotpLoginChallengeCreateDependencies,
  input: { userId: string; purpose: TotpLoginChallengePurpose },
): Promise<{ challengeToken: string; expiresAt: string }> => {
  const challengeToken = dependencies.createToken();
  const expiresAt = new Date(
    dependencies.clock.now().getTime() + totpLoginChallengeValidityMilliseconds,
  ).toISOString();
  await dependencies.challengeRepository.save({
    tokenHash: await dependencies.digestToken(challengeToken),
    userId: input.userId,
    purpose: input.purpose,
    expiresAt,
  });
  return { challengeToken, expiresAt };
};
