import { describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from '../../adapter/crypto/webCryptoHmacSha1';
import { webCryptoSha256Hex } from '../../adapter/crypto/WebCryptoSha256Hex';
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
import { userTotpRecoveryCodesUpdate } from './userTotpRecoveryCodesUpdate';

const userId = 'user-1';
const secret = new Uint8Array(20).fill(4);
const nowIso = '2026-12-24T00:00:00.000Z';
const oldPlaintext = 'EEEEEEEEEEEEEEEEEEEEEEEEEE';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const deps = await createTwoFactorTestDependencies(
    store,
    new FakeClock(nowIso),
  );
  seedMembership(store, {
    userId,
    tenantId: 'tenant-1',
    tenantSlug: 'acme',
    requireTotp: false,
  });
  await seedActiveTotpCredential(deps, {
    userId,
    secret,
    lastAcceptedStep: null,
  });
  await seedRecoveryCodes(deps, userId, [oldPlaintext]);
  return { store, deps };
};

const base = {
  userId,
  passwordHash: testPasswordHash('correct-password'),
  currentPassword: 'correct-password',
};

const currentCode = () =>
  totpCodeForStep(secret, totpStepAt(Date.parse(nowIso)), webCryptoHmacSha1);

describe('userTotpRecoveryCodesUpdate', () => {
  it('issues ten new codes and invalidates every earlier code', async () => {
    const { store, deps } = await setup();
    const result = await userTotpRecoveryCodesUpdate(deps, {
      ...base,
      code: await currentCode(),
    });
    expect(result.kind).toBe('regenerated');
    if (result.kind !== 'regenerated') return;
    expect(result.recoveryCodes).toHaveLength(10);
    const stored = store.recoveryCodes.filter((code) => code.userId === userId);
    expect(stored).toHaveLength(10);
    expect(stored.every((code) => code.usedAt === null)).toBe(true);
    const oldHash = await webCryptoSha256Hex(oldPlaintext);
    expect(stored.some((code) => code.codeHash === oldHash)).toBe(false);
    expect(store.auditLogs.map((log) => log.action)).toEqual([
      'totp.recovery_codes_regenerated',
    ]);
  });

  it('requires the current password and keeps earlier codes', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpRecoveryCodesUpdate(deps, {
        ...base,
        currentPassword: 'wrong',
        code: await currentCode(),
      }),
    ).toEqual({ kind: 'reauthentication_required' });
    expect(store.recoveryCodes).toHaveLength(1);
  });

  it('requires a current TOTP code, not a recovery code', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpRecoveryCodesUpdate(deps, { ...base, code: oldPlaintext }),
    ).toEqual({ kind: 'reauthentication_required' });
    expect(store.recoveryCodes).toHaveLength(1);
  });

  it('reports a user without an active factor', async () => {
    const { store, deps } = await setup();
    store.credentials.delete(userId);
    expect(
      await userTotpRecoveryCodesUpdate(deps, { ...base, code: '000000' }),
    ).toEqual({
      kind: 'not_enrolled',
    });
  });
});
