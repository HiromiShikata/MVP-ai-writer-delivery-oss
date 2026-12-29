import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedMembership,
} from '../../testing/twoFactorFakes';
import { webCryptoHmacSha1 } from '../../adapter/crypto/webCryptoHmacSha1';
import { webCryptoSha256Hex } from '../../adapter/crypto/WebCryptoSha256Hex';
import { normalizeRecoveryCode } from '../entity/UserRecoveryCode';
import { totpCodeForStep, totpStepAt } from '../entity/TotpCode';
import { userTotpCredentialCreate } from './userTotpCredentialCreate';
import { userTotpCredentialUpdate } from './userTotpCredentialUpdate';

const userId = 'user-1';
const startIso = '2026-12-24T00:00:00.000Z';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const clock = new FakeClock(startIso);
  const deps = await createTwoFactorTestDependencies(store, clock);
  seedMembership(store, {
    userId,
    tenantId: 'tenant-1',
    tenantSlug: 'acme',
    requireTotp: false,
  });
  const created = await userTotpCredentialCreate(deps, {
    userId,
    accountEmail: 'a@example.test',
  });
  if (created.kind !== 'created') throw new Error('setup failed');
  const secretBytes = await decryptPending(deps, store);
  return { store, clock, deps, secretBytes };
};

const decryptPending = async (
  deps: Awaited<ReturnType<typeof createTwoFactorTestDependencies>>,
  store: InMemoryTwoFactorStore,
) => {
  const pending = store.credentials.get(userId);
  if (!pending) throw new Error('no pending credential');
  return deps.cipher.decrypt({
    ciphertext: pending.encryptedSecret,
    nonce: pending.nonce,
  });
};

const codeAt = (secret: Uint8Array, epochMilliseconds: number) =>
  totpCodeForStep(secret, totpStepAt(epochMilliseconds), webCryptoHmacSha1);

describe('userTotpCredentialUpdate (enrollment confirmation)', () => {
  it('activates the pending factor with a current-step code and returns ten one-time recovery codes', async () => {
    const { store, clock, deps, secretBytes } = await setup();
    const result = await userTotpCredentialUpdate(deps, {
      userId,
      code: await codeAt(secretBytes, clock.now().getTime()),
    });
    expect(result.kind).toBe('activated');
    if (result.kind !== 'activated') return;
    expect(result.recoveryCodes).toHaveLength(10);
    expect(store.credentials.get(userId)).toMatchObject({
      status: 'active',
      activatedAt: startIso,
      lastAcceptedStep: totpStepAt(clock.now().getTime()),
    });
    expect(
      store.recoveryCodes.filter((code) => code.userId === userId),
    ).toHaveLength(10);
    for (const plaintext of result.recoveryCodes) {
      const digest = await webCryptoSha256Hex(normalizeRecoveryCode(plaintext));
      expect(store.recoveryCodes.some((code) => code.codeHash === digest)).toBe(
        true,
      );
    }
    expect(JSON.stringify([...store.recoveryCodes])).not.toContain(
      result.recoveryCodes[0],
    );
    expect(store.auditLogs.map((log) => log.action)).toEqual(['totp.enrolled']);
  });

  it('accepts a code from the previous step during confirmation', async () => {
    const { clock, deps, secretBytes } = await setup();
    const previous = await codeAt(secretBytes, clock.now().getTime() - 30000);
    expect(
      (await userTotpCredentialUpdate(deps, { userId, code: previous })).kind,
    ).toBe('activated');
  });

  it('keeps the pending factor and reports a wrong code', async () => {
    const { store, deps } = await setup();
    expect(
      await userTotpCredentialUpdate(deps, { userId, code: '000000' }),
    ).toEqual({
      kind: 'invalid_code',
    });
    expect(store.credentials.get(userId)?.status).toBe('pending');
  });

  it('reports an expired pending enrollment after five minutes', async () => {
    const { clock, deps, secretBytes } = await setup();
    const code = await codeAt(secretBytes, clock.now().getTime());
    clock.advance(5);
    expect(await userTotpCredentialUpdate(deps, { userId, code })).toEqual({
      kind: 'invalid_or_expired_enrollment',
    });
  });

  it('reports a missing pending enrollment', async () => {
    const { store, deps } = await setup();
    store.credentials.delete(userId);
    expect(
      await userTotpCredentialUpdate(deps, { userId, code: '123456' }),
    ).toEqual({
      kind: 'invalid_or_expired_enrollment',
    });
  });

  it('locks confirmation after five wrong codes', async () => {
    const { deps, secretBytes, clock } = await setup();
    for (let attempt = 0; attempt < 5; attempt += 1)
      await userTotpCredentialUpdate(deps, { userId, code: '000000' });
    expect(
      await userTotpCredentialUpdate(deps, {
        userId,
        code: await codeAt(secretBytes, clock.now().getTime()),
      }),
    ).toEqual({ kind: 'locked' });
  });
});
