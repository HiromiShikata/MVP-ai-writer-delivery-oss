import {
  generateRecoveryCodePlaintexts,
  normalizeRecoveryCode,
  type UserRecoveryCode,
} from '../entity/UserRecoveryCode';
import { matchTotpCodeStep, totpStepAt } from '../entity/TotpCode';
import { totpEnrollmentValidityMilliseconds } from '../entity/UserTotpCredential';
import type { Clock } from './adapter-interface/Clock';
import type { HmacSha1 } from './adapter-interface/HmacSha1';
import type { RandomBytes } from './adapter-interface/RandomBytes';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import { userAuditEventRecord } from './userAuditEventRecord';
import {
  userTotpAttemptFailureRecord,
  userTotpAttemptLocked,
  userTotpAttemptSuccessRecord,
} from './userTotpAttemptRecord';

export type UserTotpCredentialUpdateDependencies = {
  credentialRepository: UserTotpCredentialRepository;
  tenantRepository: TenantRepository;
  auditLogRepository: AuditLogRepository;
  cipher: TotpSecretCipher;
  hmacSha1: HmacSha1;
  randomBytes: RandomBytes;
  digestToken: (value: string) => Promise<string>;
  createId: () => string;
  clock: Clock;
};

export type UserTotpCredentialUpdateResult =
  | { kind: 'activated'; recoveryCodes: string[] }
  | { kind: 'invalid_or_expired_enrollment' }
  | { kind: 'invalid_code' }
  | { kind: 'locked' };

export const userTotpCredentialUpdate = async (
  dependencies: UserTotpCredentialUpdateDependencies,
  input: { userId: string; code: string },
): Promise<UserTotpCredentialUpdateResult> => {
  const repository = dependencies.credentialRepository;
  const now = dependencies.clock.now();
  const nowIso = now.toISOString();
  if (await userTotpAttemptLocked(repository, input.userId, nowIso))
    return { kind: 'locked' };
  const pending = await repository.findByUserId(input.userId);
  if (
    !pending ||
    pending.status !== 'pending' ||
    now.getTime() >=
      Date.parse(pending.createdAt) + totpEnrollmentValidityMilliseconds
  )
    return { kind: 'invalid_or_expired_enrollment' };
  const secret = await dependencies.cipher.decrypt({
    ciphertext: pending.encryptedSecret,
    nonce: pending.nonce,
  });
  const matchedStep = await matchTotpCodeStep(
    secret,
    input.code,
    totpStepAt(now.getTime()),
    dependencies.hmacSha1,
  );
  if (matchedStep === null) {
    await userTotpAttemptFailureRecord(repository, input.userId, nowIso);
    return { kind: 'invalid_code' };
  }
  const plaintexts = generateRecoveryCodePlaintexts(dependencies.randomBytes);
  const recoveryCodes: UserRecoveryCode[] = [];
  for (const plaintext of plaintexts)
    recoveryCodes.push({
      id: dependencies.createId(),
      userId: input.userId,
      codeHash: await dependencies.digestToken(
        normalizeRecoveryCode(plaintext),
      ),
      createdAt: nowIso,
      usedAt: null,
    });
  const activated = await repository.activate({
    userId: input.userId,
    activatedAt: nowIso,
    lastAcceptedStep: matchedStep,
    recoveryCodes,
  });
  if (!activated) return { kind: 'invalid_or_expired_enrollment' };
  await userTotpAttemptSuccessRecord(repository, input.userId, nowIso);
  await userAuditEventRecord(dependencies, {
    operatorUserId: input.userId,
    targetUserId: input.userId,
    action: 'totp.enrolled',
  });
  return { kind: 'activated', recoveryCodes: plaintexts };
};
