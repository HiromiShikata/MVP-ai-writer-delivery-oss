import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it } from 'vitest';
import type { SignupVerificationRecords } from '../../domain/usecase/adapter-interface/repository/SignupRequestRepository';
import { D1SignupRequestRepository } from './D1SignupRequestRepository';

const records: SignupVerificationRecords = {
  verifiedAt: '2026-12-24T00:00:00.000Z',
  tokenHash: 'token-hash',
  tenant: {
    id: 'tenant-1',
    name: '試験 株式会社',
    slug: 't-1',
    status: 'unpaid',
  },
  ownerRole: {
    id: 'role-1',
    tenantId: 'tenant-1',
    name: 'Owner',
    permissions: [],
  },
  user: {
    id: 'user-1',
    email: 'applicant@example.test',
    name: '試験 申込者',
    passwordHash: 'password-hash',
    status: 'active',
  },
  userRole: { userId: 'user-1', roleId: 'role-1' },
  legalConsents: [],
  session: {
    token: 'session-token',
    userId: 'user-1',
    expiresAt: '2026-12-25T00:00:00.000Z',
  },
};

const databaseFailingWith = (
  batchFailure: Error,
  statusAfterFailure: string,
): D1Database =>
  ({
    prepare: () => ({
      bind: () => ({
        first: async () => ({ status: statusAfterFailure }),
      }),
    }),
    batch: async () => {
      throw batchFailure;
    },
  }) as unknown as D1Database;

describe('D1SignupRequestRepository.saveSignupVerification', () => {
  it('rethrows the failure when the batch fails and the link is still pending', async () => {
    const failure = new Error('UNIQUE constraint failed: users.email');
    const repository = new D1SignupRequestRepository(
      databaseFailingWith(failure, 'pending'),
    );

    await expect(repository.saveSignupVerification(records)).rejects.toBe(
      failure,
    );
  });

  it('reports already_verified when the batch fails because a concurrent request verified the link', async () => {
    const repository = new D1SignupRequestRepository(
      databaseFailingWith(
        new Error('UNIQUE constraint failed: users.email'),
        'verified',
      ),
    );

    await expect(repository.saveSignupVerification(records)).resolves.toBe(
      'already_verified',
    );
  });
});
