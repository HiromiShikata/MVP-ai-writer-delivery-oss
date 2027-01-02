import type { Tenant, TenantStatus } from '../../../entity/Tenant';
import type { TenantMemberTotpStatus } from '../../../entity/TenantMemberTotpStatus';

export type TenantRepository = {
  findBySlug(slug: string): Promise<Tenant | null>;
  updateStatus(id: string, status: TenantStatus): Promise<void>;
  updateRequireTotp(tenantId: string, requireTotp: boolean): Promise<void>;
  findActiveTenantIdsByUserId(userId: string): Promise<string[]>;
  findTotpRequiredSlugsByUserId(userId: string): Promise<string[]>;
  hasActiveMembership(userId: string, tenantId: string): Promise<boolean>;
  findMemberTotpStatuses(tenantId: string): Promise<TenantMemberTotpStatus[]>;
};
