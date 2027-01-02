import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
  seedMembership,
  seedRecoveryCodes,
} from '../../testing/twoFactorFakes';
import { totpLoginChallengeCreate } from './totpLoginChallengeCreate';
import { totpLoginRecoveryCodeVerify } from './totpLoginRecoveryCodeVerify';

const userId = 'user-1';
const plaintexts = ['AAAAAAAAAAAAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBBBBBBBBBBBB'];

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const deps = await createTwoFactorTestDependencies(
    store,
    new FakeClock('2026-12-24T00:00:00.000Z'),
  );
  seedMembership(store, {
    userId,
    tenantId: 'tenant-1',
    tenantSlug: 'acme',
    requireTotp: false,
  });
  await seedActiveTotpCredential(deps, {
    userId,
    secret: new Uint8Array(20).fill(7),
    lastAcceptedStep: null,
  });
  await seedRecoveryCodes(deps, userId, plaintexts);
  return deps;
};

const newChallenge = async (deps: Awaited<ReturnType<typeof setup>>) =>
  (await totpLoginChallengeCreate(deps, { userId, purpose: 'totp' }))
    .challengeToken;

describe('totpLoginRecoveryCodeVerify', () => {
  it('completes login with an unused recovery code and marks it used', async () => {
    const deps = await setup();
    const result = await totpLoginRecoveryCodeVerify(deps, {
      challengeToken: await newChallenge(deps),
      recoveryCode: plaintexts[0],
    });
    expect(result).toEqual({ kind: 'verified', userId });
    expect(
      deps.store.recoveryCodes.find(
        (code) => code.id === `${userId}-recovery-0`,
      )?.usedAt,
    ).toBe('2026-12-24T00:00:00.000Z');
  });

  it('rejects the same recovery code when it is used a second time', async () => {
    const deps = await setup();
    await totpLoginRecoveryCodeVerify(deps, {
      challengeToken: await newChallenge(deps),
      recoveryCode: plaintexts[0],
    });
    const second = await totpLoginRecoveryCodeVerify(deps, {
      challengeToken: await newChallenge(deps),
      recoveryCode: plaintexts[0],
    });
    expect(second).toEqual({ kind: 'invalid_code' });
    expect(deps.store.challenges.size).toBe(1);
  });

  it.each([
    {
      label: 'lowercase with separators',
      input: 'aaaa-aaaa aaaa aaaa-aaaa aaaa aa',
    },
  ])('accepts a valid code written as $label', async ({ input }) => {
    const deps = await setup();
    expect(
      await totpLoginRecoveryCodeVerify(deps, {
        challengeToken: await newChallenge(deps),
        recoveryCode: input,
      }),
    ).toEqual({ kind: 'verified', userId });
  });

  it('rejects a malformed or unknown code', async () => {
    const deps = await setup();
    expect(
      await totpLoginRecoveryCodeVerify(deps, {
        challengeToken: await newChallenge(deps),
        recoveryCode: 'not-a-code',
      }),
    ).toEqual({ kind: 'invalid_code' });
  });

  it('shares the user attempt lock with TOTP codes', async () => {
    const deps = await setup();
    for (let attempt = 0; attempt < 5; attempt += 1)
      await totpLoginRecoveryCodeVerify(deps, {
        challengeToken: await newChallenge(deps),
        recoveryCode: 'CCCCCCCCCCCCCCCCCCCCCCCCCC',
      });
    expect(
      await totpLoginRecoveryCodeVerify(deps, {
        challengeToken: await newChallenge(deps),
        recoveryCode: plaintexts[1],
      }),
    ).toEqual({ kind: 'locked' });
    expect(
      deps.store.recoveryCodes.find(
        (code) => code.id === `${userId}-recovery-1`,
      )?.usedAt,
    ).toBeNull();
  });
});
