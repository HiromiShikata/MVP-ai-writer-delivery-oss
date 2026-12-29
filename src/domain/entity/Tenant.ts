export type TenantStatus = 'active' | 'suspended' | 'unpaid';

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  requireTotp: boolean;
};
