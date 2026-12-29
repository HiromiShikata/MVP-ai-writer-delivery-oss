import {
  normalizeRecoveryCode,
  recoveryCodeFormat,
} from '../entity/UserRecoveryCode';
import type { Clock } from './adapter-interface/Clock';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import {
  userTotpAttemptFailureRecord,
  userTotpAttemptLocked,
  userTotpAttemptSuccessRecord,
  type UserTotpAttemptRepository,
} from './userTotpAttemptRecord';

export type UserTotpRecoveryCodeVerifyDependencies = {
  credentialRepository: Pick<
    UserTotpCredentialRepository,
    'consumeRecoveryCode'
  > &
    UserTotpAttemptRepository;
  digestToken: (value: string) => Promise<string>;
  clock: Clock;
};

export type UserTotpRecoveryCodeVerifyResult =
  'verified' | 'invalid_code' | 'locked';

export const userTotpRecoveryCodeVerify = async (
  dependencies: UserTotpRecoveryCodeVerifyDependencies,
  userId: string,
  recoveryCode: string,
): Promise<UserTotpRecoveryCodeVerifyResult> => {
  const repository = dependencies.credentialRepository;
  const nowIso = dependencies.clock.now().toISOString();
  if (await userTotpAttemptLocked(repository, userId, nowIso)) return 'locked';
  const normalized = normalizeRecoveryCode(recoveryCode);
  const consumed =
    recoveryCodeFormat.test(normalized) &&
    (await repository.consumeRecoveryCode(
      userId,
      await dependencies.digestToken(normalized),
      nowIso,
    ));
  if (!consumed) {
    await userTotpAttemptFailureRecord(repository, userId, nowIso);
    return 'invalid_code';
  }
  await userTotpAttemptSuccessRecord(repository, userId, nowIso);
  return 'verified';
};
