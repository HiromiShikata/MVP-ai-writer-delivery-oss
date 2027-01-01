import type { Clock } from './adapter-interface/Clock';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';

export type TenantTotpRequirementUpdateDependencies = {
  tenantRepository: Pick<TenantRepository, 'updateRequireTotp'>;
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
