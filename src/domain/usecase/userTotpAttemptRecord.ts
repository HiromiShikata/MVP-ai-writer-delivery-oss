import {
  totpAttemptGuardAfterFailure,
  totpAttemptGuardClearedFor,
  totpAttemptGuardLocked,
  type UserTotpAttemptGuard,
} from '../entity/UserTotpAttemptGuard';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';

export type UserTotpAttemptRepository = Pick<
  UserTotpCredentialRepository,
  'findAttemptGuard' | 'saveAttemptGuard'
>;

export const userTotpAttemptLocked = async (
  repository: UserTotpAttemptRepository,
  userId: string,
  nowIso: string,
): Promise<boolean> =>
  totpAttemptGuardLocked(await repository.findAttemptGuard(userId), nowIso);

export const userTotpAttemptFailureRecord = async (
  repository: UserTotpAttemptRepository,
  userId: string,
  nowIso: string,
): Promise<void> => {
  const guard: UserTotpAttemptGuard = totpAttemptGuardAfterFailure(
    await repository.findAttemptGuard(userId),
    userId,
    nowIso,
  );
  await repository.saveAttemptGuard(guard);
};

export const userTotpAttemptSuccessRecord = async (
  repository: UserTotpAttemptRepository,
  userId: string,
  nowIso: string,
): Promise<void> => {
  const guard = await repository.findAttemptGuard(userId);
  if (guard && (guard.failedAttemptCount > 0 || guard.lockedUntil !== null))
    await repository.saveAttemptGuard(
      totpAttemptGuardClearedFor(userId, nowIso),
    );
};
