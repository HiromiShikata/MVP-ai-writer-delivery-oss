import type { Clock } from './adapter-interface/Clock';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { SessionRepository } from './adapter-interface/repository/SessionRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';

export type TenantTotpRequirementUpdateDependencies = {
  tenantRepository: Pick<TenantRepository, 'updateRequireTotp'>;
  credentialRepository: Pick<
    UserTotpCredentialRepository,
    'findUnenrolledMemberUserIds'
  >;
  sessionRepository: SessionRepository;
  auditLogRepository: AuditLogRepository;
  clock: Clock;
};

export const tenantTotpRequirementUpdate = async (
  dependencies: TenantTotpRequirementUpdateDependencies,
  input: { tenantId: string; actorUserId: string; requireTotp: boolean },
): Promise<{ requireTotp: boolean }> => {
  await dependencies.tenantRepository.updateRequireTotp(
    input.tenantId,
    input.requireTotp,
  );
  if (input.requireTotp) {
    const unenrolledUserIds =
      await dependencies.credentialRepository.findUnenrolledMemberUserIds(
        input.tenantId,
      );
    if (unenrolledUserIds.length > 0)
      await dependencies.sessionRepository.deleteByUserIds(unenrolledUserIds);
  }
  await dependencies.auditLogRepository.record({
    tenantId: input.tenantId,
    userId: input.actorUserId,
    action: input.requireTotp
      ? 'tenant.totp_requirement_enabled'
      : 'tenant.totp_requirement_disabled',
    targetType: 'tenant',
    targetId: input.tenantId,
    createdAt: dependencies.clock.now().toISOString(),
  });
  return { requireTotp: input.requireTotp };
};
