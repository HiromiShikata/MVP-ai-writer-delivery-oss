import { isSixDigitCode } from '../entity/TotpCode';
import type { Clock } from './adapter-interface/Clock';
import type { HmacSha1 } from './adapter-interface/HmacSha1';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { SessionRepository } from './adapter-interface/repository/SessionRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import { userAuditEventRecord } from './userAuditEventRecord';
import { userTotpCodeVerify } from './userTotpCodeVerify';
import { userTotpRecoveryCodeVerify } from './userTotpRecoveryCodeVerify';

export type UserTotpCredentialDeleteDependencies = {
  credentialRepository: UserTotpCredentialRepository;
  sessionRepository: SessionRepository;
  tenantRepository: TenantRepository;
  auditLogRepository: AuditLogRepository;
  cipher: TotpSecretCipher;
  hmacSha1: HmacSha1;
  digestToken: (value: string) => Promise<string>;
  verifyPassword: (plain: string, stored: string) => Promise<boolean>;
  clock: Clock;
};

export type UserTotpCredentialDeleteResult =
  | { kind: 'deleted' }
  | { kind: 'not_enrolled' }
  | { kind: 'tenant_requires_totp' }
  | { kind: 'reauthentication_required' }
  | { kind: 'locked' };

export const userTotpCredentialDelete = async (
  dependencies: UserTotpCredentialDeleteDependencies,
  input: {
    userId: string;
    passwordHash: string;
    currentPassword: string;
    code: string;
  },
): Promise<UserTotpCredentialDeleteResult> => {
  const credential = await dependencies.credentialRepository.findByUserId(
    input.userId,
  );
  if (credential?.status !== 'active') return { kind: 'not_enrolled' };
  const requiringSlugs =
    await dependencies.tenantRepository.findTotpRequiredSlugsByUserId(
      input.userId,
    );
  if (requiringSlugs.length > 0) return { kind: 'tenant_requires_totp' };
  if (
    !(await dependencies.verifyPassword(
      input.currentPassword,
      input.passwordHash,
    ))
  )
    return { kind: 'reauthentication_required' };
  const factorResult = isSixDigitCode(input.code)
    ? await userTotpCodeVerify(dependencies, input.userId, input.code)
    : await userTotpRecoveryCodeVerify(dependencies, input.userId, input.code);
  if (factorResult === 'locked') return { kind: 'locked' };
  if (factorResult !== 'verified') return { kind: 'reauthentication_required' };
  await dependencies.credentialRepository.deleteByUserId(input.userId);
  await dependencies.sessionRepository.deleteByUserIds([input.userId]);
  await userAuditEventRecord(dependencies, {
    operatorUserId: input.userId,
    targetUserId: input.userId,
    action: 'totp.disabled',
  });
  return { kind: 'deleted' };
};
