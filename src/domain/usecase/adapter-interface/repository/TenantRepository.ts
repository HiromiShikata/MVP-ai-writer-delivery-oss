import type { Tenant, TenantStatus } from '../../../entity/Tenant';

export type TenantRepository = {
  findBySlug(slug: string): Promise<Tenant | null>;
  updateStatus(id: string, status: TenantStatus): Promise<void>;
};
