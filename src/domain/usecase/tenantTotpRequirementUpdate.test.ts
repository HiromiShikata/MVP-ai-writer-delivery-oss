import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
  seedMembership,
} from '../../testing/twoFactorFakes';
import { tenantTotpRequirementUpdate } from './tenantTotpRequirementUpdate';

const tenantId = 'tenant-a';
const nowIso = '2026-12-24T00:00:00.000Z';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const deps = await createTwoFactorTestDependencies(
    store,
    new FakeClock(nowIso),
  );
  seedMembership(store, {
    userId: 'enrolled',
    tenantId,
    tenantSlug: 'acme',
    requireTotp: false,
  });
  seedMembership(store, {
    userId: 'unenrolled',
    tenantId,
    tenantSlug: 'acme',
    requireTotp: false,
  });
  await seedActiveTotpCredential(deps, {
    userId: 'enrolled',
    secret: new Uint8Array(20),
    lastAcceptedStep: null,
  });
  store.sessions.push(
    { token: 'e1', userId: 'enrolled' },
    { token: 'u1', userId: 'unenrolled' },
    { token: 'x1', userId: 'outsider' },
  );
  return { store, deps };
};

describe('tenantTotpRequirementUpdate', () => {
  it('on enable, keeps sessions of unenrolled members and enrolled members', async () => {
    const { store, deps } = await setup();
    const result = await tenantTotpRequirementUpdate(deps, {
      tenantId,
      actorUserId: 'owner-a',
      requireTotp: true,
    });
    expect(result).toEqual({ requireTotp: true });
    expect(store.tenants.get(tenantId)?.requireTotp).toBe(true);
    expect(store.sessions.map((s) => s.userId).sort()).toEqual([
      'enrolled',
      'outsider',
      'unenrolled',
    ]);
    expect(store.credentials.has('enrolled')).toBe(true);
    expect(store.auditLogs.map((log) => log.action)).toEqual([
      'tenant.totp_requirement_enabled',
    ]);
  });

  it('on disable, changes no session and keeps every personal factor', async () => {
    const { store, deps } = await setup();
    store.tenants.set(tenantId, {
      id: tenantId,
      name: 'acme',
      slug: 'acme',
      status: 'active',
      requireTotp: true,
    });
    await tenantTotpRequirementUpdate(deps, {
      tenantId,
      actorUserId: 'owner-a',
      requireTotp: false,
    });
    expect(store.tenants.get(tenantId)?.requireTotp).toBe(false);
    expect(store.sessions).toHaveLength(3);
    expect(store.credentials.has('enrolled')).toBe(true);
    expect(store.auditLogs.map((log) => log.action)).toEqual([
      'tenant.totp_requirement_disabled',
    ]);
  });
});
