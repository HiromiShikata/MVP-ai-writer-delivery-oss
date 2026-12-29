import {
  generateRecoveryCodePlaintexts,
  normalizeRecoveryCode,
  type UserRecoveryCode,
} from '../entity/UserRecoveryCode';
import type { Clock } from './adapter-interface/Clock';
import type { HmacSha1 } from './adapter-interface/HmacSha1';
import type { RandomBytes } from './adapter-interface/RandomBytes';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import { userAuditEventRecord } from './userAuditEventRecord';
import { userTotpCodeVerify } from './userTotpCodeVerify';

export type UserTotpRecoveryCodesUpdateDependencies = {
  credentialRepository: UserTotpCredentialRepository;
  tenantRepository: TenantRepository;
  auditLogRepository: AuditLogRepository;
  cipher: TotpSecretCipher;
  hmacSha1: HmacSha1;
  randomBytes: RandomBytes;
  digestToken: (value: string) => Promise<string>;
  createId: () => string;
  verifyPassword: (plain: string, stored: string) => Promise<boolean>;
  clock: Clock;
};

export type UserTotpRecoveryCodesUpdateResult =
  | { kind: 'regenerated'; recoveryCodes: string[] }
  | { kind: 'not_enrolled' }
  | { kind: 'reauthentication_required' }
  | { kind: 'locked' };

export const userTotpRecoveryCodesUpdate = async (
  dependencies: UserTotpRecoveryCodesUpdateDependencies,
  input: {
    userId: string;
    passwordHash: string;
    currentPassword: string;
    code: string;
  },
): Promise<UserTotpRecoveryCodesUpdateResult> => {
  const credential = await dependencies.credentialRepository.findByUserId(
    input.userId,
  );
  if (credential?.status !== 'active') return { kind: 'not_enrolled' };
  if (
    !(await dependencies.verifyPassword(
      input.currentPassword,
      input.passwordHash,
    ))
  )
    return { kind: 'reauthentication_required' };
  const factorResult = await userTotpCodeVerify(
    dependencies,
    input.userId,
    input.code,
  );
  if (factorResult === 'locked') return { kind: 'locked' };
  if (factorResult !== 'verified') return { kind: 'reauthentication_required' };
  const nowIso = dependencies.clock.now().toISOString();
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
  await dependencies.credentialRepository.replaceRecoveryCodes(
    input.userId,
    recoveryCodes,
  );
  await userAuditEventRecord(dependencies, {
    operatorUserId: input.userId,
    targetUserId: input.userId,
    action: 'totp.recovery_codes_regenerated',
  });
  return { kind: 'regenerated', recoveryCodes: plaintexts };
};
