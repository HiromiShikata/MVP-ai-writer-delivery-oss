import type { Clock } from './adapter-interface/Clock';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { SessionRepository } from './adapter-interface/repository/SessionRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { TotpLoginChallengeRepository } from './adapter-interface/repository/TotpLoginChallengeRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';
import { userSessionDelete } from './userSessionDelete';

export type UserTotpCredentialResetDependencies = {
  credentialRepository: Pick<UserTotpCredentialRepository, 'deleteByUserId'>;
  sessionRepository: SessionRepository;
  challengeRepository: TotpLoginChallengeRepository;
  tenantRepository: Pick<TenantRepository, 'hasActiveMembership'>;
  auditLogRepository: AuditLogRepository;
  clock: Clock;
};

export type UserTotpCredentialResetResult =
  { kind: 'reset' } | { kind: 'forbidden' } | { kind: 'not_found' };

export const userTotpCredentialReset = async (
  dependencies: UserTotpCredentialResetDependencies,
  input: {
    actorUserId: string;
    actorIsSuperAdmin: boolean;
    tenantId: string;
    targetUserId: string;
  },
): Promise<UserTotpCredentialResetResult> => {
  // The reset removes the factor and revokes the sessions of the user in every
  // tenant, so only an account-wide super admin may perform it.
  if (!input.actorIsSuperAdmin) return { kind: 'forbidden' };
  if (
    !(await dependencies.tenantRepository.hasActiveMembership(
      input.targetUserId,
      input.tenantId,
    ))
  )
    return { kind: 'not_found' };
  await dependencies.credentialRepository.deleteByUserId(input.targetUserId);
  await userSessionDelete(dependencies, input.targetUserId);
  await dependencies.auditLogRepository.record({
    tenantId: input.tenantId,
    userId: input.actorUserId,
    action: 'user.totp_reset',
    targetType: 'user',
    targetId: input.targetUserId,
    createdAt: dependencies.clock.now().toISOString(),
  });
  return { kind: 'reset' };
};
