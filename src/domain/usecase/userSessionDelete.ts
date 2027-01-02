import type { SessionRepository } from './adapter-interface/repository/SessionRepository';
import type { TotpLoginChallengeRepository } from './adapter-interface/repository/TotpLoginChallengeRepository';

export const userSessionDelete = async (
  dependencies: {
    sessionRepository: SessionRepository;
    challengeRepository: TotpLoginChallengeRepository;
  },
  userId: string,
): Promise<void> => {
  await dependencies.sessionRepository.deleteByUserIds([userId]);
  await dependencies.challengeRepository.deleteByUserId(userId);
};
