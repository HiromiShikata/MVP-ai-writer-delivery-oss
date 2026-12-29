import { isTotpLoginChallengeExpired } from '../entity/TotpLoginChallenge';
import type { HmacSha1 } from './adapter-interface/HmacSha1';
import type { Clock } from './adapter-interface/Clock';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { TotpLoginChallengeRepository } from './adapter-interface/repository/TotpLoginChallengeRepository';
import { userAuditEventRecord } from './userAuditEventRecord';
import { userTotpCodeVerify } from './userTotpCodeVerify';

export type TotpLoginCodeVerifyDependencies = {
  challengeRepository: TotpLoginChallengeRepository;
  credentialRepository: Parameters<
    typeof userTotpCodeVerify
  >[0]['credentialRepository'];
  tenantRepository: TenantRepository;
  auditLogRepository: AuditLogRepository;
  digestToken: (value: string) => Promise<string>;
  hmacSha1: HmacSha1;
  cipher: TotpSecretCipher;
  clock: Clock;
};

export type TotpLoginCodeVerifyResult =
  | { kind: 'verified'; userId: string }
  | { kind: 'invalid_challenge' }
  | { kind: 'invalid_code' }
  | { kind: 'locked' };

export const totpLoginCodeVerify = async (
  dependencies: TotpLoginCodeVerifyDependencies,
  input: { challengeToken: string; code: string },
): Promise<TotpLoginCodeVerifyResult> => {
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
  const result = await userTotpCodeVerify(
    dependencies,
    challenge.userId,
    input.code,
  );
  if (result === 'not_enrolled') return { kind: 'invalid_challenge' };
  if (result !== 'verified') {
    await userAuditEventRecord(dependencies, {
      operatorUserId: challenge.userId,
      targetUserId: challenge.userId,
      action: 'auth.totp_login_failed',
    });
    return { kind: result };
  }
  await dependencies.challengeRepository.deleteByTokenHash(tokenHash);
  await userAuditEventRecord(dependencies, {
    operatorUserId: challenge.userId,
    targetUserId: challenge.userId,
    action: 'auth.totp_login_succeeded',
  });
  return { kind: 'verified', userId: challenge.userId };
};
