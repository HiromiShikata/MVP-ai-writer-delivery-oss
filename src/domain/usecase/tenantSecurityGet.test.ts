import { describe, expect, it } from 'vitest';
import type { Tenant } from '../entity/Tenant';
import type { TenantMemberTotpStatus } from '../entity/TenantMemberTotpStatus';
import { tenantSecurityGet } from './tenantSecurityGet';

const tenant: Tenant = {
  id: 'tenant-1',
  name: 'Acme',
  slug: 'acme',
  status: 'active',
  requireTotp: false,
};

const member = (
  userId: string,
  authenticatorActive: boolean,
): TenantMemberTotpStatus => ({
  id: userId,
  name: `Name ${userId}`,
  email: `${userId}@example.test`,
  authenticatorActive,
});

describe('tenantSecurityGet', () => {
  it('returns the requirement, each member with the authenticator state, and the count not yet enrolled', async () => {
    const cases: {
      name: string;
      requireTotp: boolean;
      members: TenantMemberTotpStatus[];
      notEnrolledCount: number;
    }[] = [
      {
        name: 'no members',
        requireTotp: false,
        members: [],
        notEnrolledCount: 0,
      },
      {
        name: 'all enrolled',
        requireTotp: true,
        members: [member('a', true), member('b', true)],
        notEnrolledCount: 0,
      },
      {
        name: 'mixed',
        requireTotp: true,
        members: [member('a', true), member('b', false), member('c', false)],
        notEnrolledCount: 2,
      },
      {
        name: 'none enrolled',
        requireTotp: false,
        members: [member('a', false)],
        notEnrolledCount: 1,
      },
    ];
    for (const testCase of cases) {
      const result = await tenantSecurityGet(
        {
          tenantRepository: {
            findMemberTotpStatuses: async (tenantId) => {
              expect(tenantId).toBe(tenant.id);
              return testCase.members;
            },
          },
        },
        { tenant: { ...tenant, requireTotp: testCase.requireTotp } },
      );
      expect(result, testCase.name).toEqual({
        requireTotp: testCase.requireTotp,
        notEnrolledCount: testCase.notEnrolledCount,
        members: testCase.members,
      });
    }
  });
});
