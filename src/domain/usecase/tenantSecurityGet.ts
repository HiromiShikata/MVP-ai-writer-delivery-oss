import type { Tenant } from '../entity/Tenant';
import type { TenantMemberTotpStatus } from '../entity/TenantMemberTotpStatus';
import type { TenantRepository } from './adapter-interface/repository/TenantRepository';

export type TenantSecurity = {
  requireTotp: boolean;
  notEnrolledCount: number;
  members: TenantMemberTotpStatus[];
};

export const tenantSecurityGet = async (
  dependencies: {
    tenantRepository: Pick<TenantRepository, 'findMemberTotpStatuses'>;
  },
  input: { tenant: Tenant },
): Promise<TenantSecurity> => {
  const members = await dependencies.tenantRepository.findMemberTotpStatuses(
    input.tenant.id,
  );
  return {
    requireTotp: input.tenant.requireTotp,
    notEnrolledCount: members.filter((member) => !member.authenticatorActive)
      .length,
    members,
  };
};
