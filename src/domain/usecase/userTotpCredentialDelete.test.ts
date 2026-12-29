import { describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from '../../adapter/crypto/webCryptoHmacSha1';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
  seedMembership,
  seedRecoveryCodes,
  testPasswordHash,
} from '../../testing/twoFactorFakes';
import { totpCodeForStep, totpStepAt } from '../entity/TotpCode';
import { userTotpCredentialDelete } from './userTotpCredentialDelete';

const userId = 'user-1';
const tenantId = 'tenant-1';
const secret = new Uint8Array(20).fill(9);
const nowIso = '2026-12-24T00:00:00.000Z';
const recoveryPlaintext = 'DDDDDDDDDDDDDDDDDDDDDDDDDD';

const setup = async (requireTotp: boolean) => {
  const store = new InMemoryTwoFactorStore();
  const deps = await createTwoFactorTestDependencies(
    store,
    new FakeClock(nowIso),
  );
  seedMembership(store, { userId, tenantId, tenantSlug: 'acme', requireTotp });
  await seedActiveTotpCredential(deps, {
    userId,
    secret,
    lastAcceptedStep: null,
  });
  await seedRecoveryCodes(deps, userId, [recoveryPlaintext]);
  store.sessions.push(
    { token: 'session-a', userId },
    { token: 'session-b', userId: 'other' },
  );
  return { store, deps };
};

const input = (overrides: Partial<{ password: string; code: string }>) => ({
  userId,
  passwordHash: testPasswordHash('correct-password'),
  currentPassword: 'correct-password',
  code: '000000',
  ...overrides,
});

describe('userTotpCredentialDelete', () => {
  it('removes the factor, its recovery codes, and every session of the user with a current TOTP code', async () => {
    const { store, deps } = await setup(false);
    const code = await totpCodeForStep(
      secret,
      totpStepAt(Date.parse(nowIso)),
      webCryptoHmacSha1,
    );
    expect(await userTotpCredentialDelete(deps, input({ code }))).toEqual({
      kind: 'deleted',
    });
    expect(store.credentials.has(userId)).toBe(false);
    expect(store.recoveryCodes.filter((c) => c.userId === userId)).toHaveLength(
      0,
    );
    expect(store.sessions.map((s) => s.userId)).toEqual(['other']);
    expect(store.auditLogs.map((log) => log.action)).toEqual(['totp.disabled']);
  });

  it('accepts an unused recovery code in place of a TOTP code', async () => {
    const { store, deps } = await setup(false);
    expect(
      await userTotpCredentialDelete(deps, input({ code: recoveryPlaintext })),
    ).toEqual({
      kind: 'deleted',
    });
    expect(store.credentials.has(userId)).toBe(false);
  });

  it('refuses while a tenant of the user requires a second factor and keeps the credential and sessions', async () => {
    const { store, deps } = await setup(true);
    expect(
      await userTotpCredentialDelete(deps, input({ code: recoveryPlaintext })),
    ).toEqual({
      kind: 'tenant_requires_totp',
    });
    expect(store.credentials.has(userId)).toBe(true);
    expect(store.sessions.map((s) => s.userId)).toEqual([userId, 'other']);
  });

  it('requires the current password', async () => {
    const { store, deps } = await setup(false);
    expect(
      await userTotpCredentialDelete(
        deps,
        input({ code: recoveryPlaintext, currentPassword: 'wrong' }),
      ),
    ).toEqual({ kind: 'reauthentication_required' });
    expect(store.credentials.has(userId)).toBe(true);
  });

  it('requires a valid second factor code', async () => {
    const { store, deps } = await setup(false);
    expect(
      await userTotpCredentialDelete(deps, input({ code: '999999' })),
    ).toEqual({
      kind: 'reauthentication_required',
    });
    expect(store.credentials.has(userId)).toBe(true);
  });

  it('reports a user who has no active factor', async () => {
    const { store, deps } = await setup(false);
    store.credentials.delete(userId);
    expect(
      await userTotpCredentialDelete(deps, input({ code: '000000' })),
    ).toEqual({
      kind: 'not_enrolled',
    });
  });
});
