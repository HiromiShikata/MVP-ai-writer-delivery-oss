import {
  totpAttemptGuardClearedFor,
  totpAttemptGuardLocked,
  totpFailureLimit,
  totpLockMilliseconds,
} from '../entity/UserTotpAttemptGuard';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';

export type UserTotpAttemptRepository = Pick<
  UserTotpCredentialRepository,
  'findAttemptGuard' | 'saveAttemptGuard' | 'recordAttemptFailure'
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
): Promise<void> =>
  // One atomic repository operation, so concurrent failures are never lost.
  repository.recordAttemptFailure({
    userId,
    nowIso,
    failureLimit: totpFailureLimit,
    lockedUntil: new Date(
      Date.parse(nowIso) + totpLockMilliseconds,
    ).toISOString(),
  });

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
