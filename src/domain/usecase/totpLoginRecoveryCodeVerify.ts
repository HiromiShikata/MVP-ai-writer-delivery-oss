import { isTotpLoginChallengeExpired } from '../entity/TotpLoginChallenge';
import type { Clock } from './adapter-interface/Clock';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { TotpLoginChallengeRepository } from './adapter-interface/repository/TotpLoginChallengeRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import { userAuditEventRecord } from './userAuditEventRecord';
import { userTotpRecoveryCodeVerify } from './userTotpRecoveryCodeVerify';

export type TotpLoginRecoveryCodeVerifyDependencies = {
  challengeRepository: TotpLoginChallengeRepository;
  credentialRepository: Parameters<
    typeof userTotpRecoveryCodeVerify
  >[0]['credentialRepository'];
  tenantRepository: TenantRepository;
  auditLogRepository: AuditLogRepository;
  digestToken: (value: string) => Promise<string>;
  clock: Clock;
};

export type TotpLoginRecoveryCodeVerifyResult =
  | { kind: 'verified'; userId: string }
  | { kind: 'invalid_challenge' }
  | { kind: 'invalid_code' }
  | { kind: 'locked' };

export const totpLoginRecoveryCodeVerify = async (
  dependencies: TotpLoginRecoveryCodeVerifyDependencies & {
    credentialRepository: UserTotpCredentialRepository;
  },
  input: { challengeToken: string; recoveryCode: string },
): Promise<TotpLoginRecoveryCodeVerifyResult> => {
  const nowIso = dependencies.clock.now().toISOString();
  const tokenHash = await dependencies.digestToken(input.challengeToken);
  const challenge =
    await dependencies.challengeRepository.findByTokenHash(tokenHash);
  if (
    !challenge ||
    challenge.purpose !== 'totp' ||
    isTotpLoginChallengeExpired(challenge, nowIso)
  )
    return { kind: 'invalid_challenge' };
  const result = await userTotpRecoveryCodeVerify(
    dependencies,
    challenge.userId,
    input.recoveryCode,
  );
  if (result !== 'verified') {
    await userAuditEventRecord(dependencies, {
      operatorUserId: challenge.userId,
      targetUserId: challenge.userId,
      action: 'auth.recovery_code_login_failed',
    });
    return { kind: result };
  }
  await dependencies.challengeRepository.deleteByTokenHash(tokenHash);
  await userAuditEventRecord(dependencies, {
    operatorUserId: challenge.userId,
    targetUserId: challenge.userId,
    action: 'auth.recovery_code_login_succeeded',
  });
  return { kind: 'verified', userId: challenge.userId };
};
