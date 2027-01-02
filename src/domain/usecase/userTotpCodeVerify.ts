import {
  isSixDigitCode,
  matchTotpCodeStep,
  totpStepAt,
} from '../entity/TotpCode';
import type { HmacSha1 } from './adapter-interface/HmacSha1';
import type { Clock } from './adapter-interface/Clock';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import {
  userTotpAttemptFailureRecord,
  userTotpAttemptLocked,
  userTotpAttemptSuccessRecord,
  type UserTotpAttemptRepository,
} from './userTotpAttemptRecord';

export type UserTotpCodeVerifyDependencies = {
  credentialRepository: Pick<
    UserTotpCredentialRepository,
    'findByUserId' | 'recordAcceptedStep'
  > &
    UserTotpAttemptRepository;
  cipher: TotpSecretCipher;
  hmacSha1: HmacSha1;
  clock: Clock;
};

export type UserTotpCodeVerifyResult =
  'verified' | 'invalid_code' | 'locked' | 'not_enrolled';

export const userTotpCodeVerify = async (
  dependencies: UserTotpCodeVerifyDependencies,
  userId: string,
  code: string,
): Promise<UserTotpCodeVerifyResult> => {
  const repository = dependencies.credentialRepository;
  const nowIso = dependencies.clock.now().toISOString();
  if (await userTotpAttemptLocked(repository, userId, nowIso)) return 'locked';
  const credential = await repository.findByUserId(userId);
  if (!credential || credential.status !== 'active') return 'not_enrolled';
  const secret = await dependencies.cipher.decrypt({
    ciphertext: credential.encryptedSecret,
    nonce: credential.nonce,
  });
  const matchedStep = isSixDigitCode(code)
    ? await matchTotpCodeStep(
        secret,
        code,
        totpStepAt(dependencies.clock.now().getTime()),
        dependencies.hmacSha1,
      )
    : null;
  const replayed =
    matchedStep !== null &&
    credential.lastAcceptedStep !== null &&
    matchedStep <= credential.lastAcceptedStep;
  if (
    matchedStep === null ||
    replayed ||
    !(await repository.recordAcceptedStep(userId, matchedStep))
  ) {
    await userTotpAttemptFailureRecord(repository, userId, nowIso);
    return 'invalid_code';
  }
  await userTotpAttemptSuccessRecord(repository, userId, nowIso);
  return 'verified';
};
