import type { Clock } from './adapter-interface/Clock';
import type { AuditLogRepository } from './adapter-interface/repository/AuditLogRepository';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';

export type UserAuditEventRecordDependencies = {
  tenantRepository: Pick<TenantRepository, 'findActiveTenantIdsByUserId'>;
  auditLogRepository: AuditLogRepository;
  clock: Clock;
};

export const userAuditEventRecord = async (
  dependencies: UserAuditEventRecordDependencies,
  input: { operatorUserId: string; targetUserId: string; action: string },
): Promise<void> => {
  const createdAt = dependencies.clock.now().toISOString();
  const tenantIds =
    await dependencies.tenantRepository.findActiveTenantIdsByUserId(
      input.targetUserId,
    );
  for (const tenantId of tenantIds)
    await dependencies.auditLogRepository.record({
      tenantId,
      userId: input.operatorUserId,
      action: input.action,
      targetType: 'user',
      targetId: input.targetUserId,
      createdAt,
    });
};
