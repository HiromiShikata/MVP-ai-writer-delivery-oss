import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
  seedMembership,
  seedRecoveryCodes,
} from '../../testing/twoFactorFakes';
import { userTotpCredentialReset } from './userTotpCredentialReset';

const nowIso = '2026-12-24T00:00:00.000Z';
const targetUserId = 'target-user';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const deps = await createTwoFactorTestDependencies(
    store,
    new FakeClock(nowIso),
  );
  seedMembership(store, {
    userId: targetUserId,
    tenantId: 'tenant-a',
    tenantSlug: 'acme',
    requireTotp: true,
  });
  seedMembership(store, {
    userId: 'owner-b',
    tenantId: 'tenant-b',
    tenantSlug: 'other',
    requireTotp: false,
  });
  await seedActiveTotpCredential(deps, {
    userId: targetUserId,
    secret: new Uint8Array(20).fill(2),
    lastAcceptedStep: 3,
  });
  await seedRecoveryCodes(deps, targetUserId, ['FFFFFFFFFFFFFFFFFFFFFFFFFF']);
  store.sessions.push(
    { token: 's1', userId: targetUserId },
    { token: 's2', userId: 'keeper' },
  );
  await deps.challengeRepository.save({
    tokenHash: 'pending',
    userId: targetUserId,
    purpose: 'totp',
    expiresAt: '2026-12-24T00:05:00.000Z',
  });
  return { store, deps };
};

describe('userTotpCredentialReset', () => {
  it('lets a super admin remove the factor, revoke sessions and challenges, and audit it', async () => {
    const { store, deps } = await setup();
    const result = await userTotpCredentialReset(deps, {
      actorUserId: 'superadmin',
      actorIsSuperAdmin: true,
      tenantId: 'tenant-a',
      targetUserId,
    });
    expect(result).toEqual({ kind: 'reset' });
    expect(store.credentials.has(targetUserId)).toBe(false);
    expect(
      store.recoveryCodes.filter((c) => c.userId === targetUserId),
    ).toHaveLength(0);
    expect(store.sessions.map((s) => s.userId)).toEqual(['keeper']);
    expect(store.challenges.size).toBe(0);
    expect(store.auditLogs).toEqual([
      expect.objectContaining({
        tenantId: 'tenant-a',
        userId: 'superadmin',
        action: 'user.totp_reset',
        targetType: 'user',
        targetId: targetUserId,
      }),
    ]);
  });

  it('refuses the fixed Owner of the same tenant, who is not a super admin, and changes nothing', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpCredentialReset(deps, {
        actorUserId: 'owner-a',
        actorIsSuperAdmin: false,
        tenantId: 'tenant-a',
        targetUserId,
      }),
    ).toEqual({ kind: 'forbidden' });
    expect(store.credentials.has(targetUserId)).toBe(true);
    expect(store.sessions).toHaveLength(2);
    expect(store.auditLogs).toHaveLength(0);
  });

  it('refuses an Owner of another tenant, who is not a super admin, and changes nothing', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpCredentialReset(deps, {
        actorUserId: 'owner-b',
        actorIsSuperAdmin: false,
        tenantId: 'tenant-a',
        targetUserId,
      }),
    ).toEqual({ kind: 'forbidden' });
    expect(store.credentials.has(targetUserId)).toBe(true);
    expect(store.sessions).toHaveLength(2);
    expect(store.auditLogs).toHaveLength(0);
  });

  it('does not reset a user without an active membership in the tenant', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpCredentialReset(deps, {
        actorUserId: 'superadmin',
        actorIsSuperAdmin: true,
        tenantId: 'tenant-a',
        targetUserId: 'outsider',
      }),
    ).toEqual({ kind: 'not_found' });
    expect(store.credentials.has(targetUserId)).toBe(true);
  });
});
