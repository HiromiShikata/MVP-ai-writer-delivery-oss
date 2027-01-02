import { beforeEach, describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from '../../adapter/crypto/webCryptoHmacSha1';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
  seedMembership,
} from '../../testing/twoFactorFakes';
import { totpCodeForStep, totpStepAt } from '../entity/TotpCode';
import { totpLoginChallengeCreate } from './totpLoginChallengeCreate';
import { totpLoginCodeVerify } from './totpLoginCodeVerify';

const secret = new TextEncoder().encode('12345678901234567890');
const userId = 'user-1';
const tenantId = 'tenant-1';
const startIso = '2026-12-24T00:00:00.000Z';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const clock = new FakeClock(startIso);
  const deps = await createTwoFactorTestDependencies(store, clock);
  seedMembership(store, {
    userId,
    tenantId,
    tenantSlug: 'acme',
    requireTotp: false,
  });
  await seedActiveTotpCredential(deps, {
    userId,
    secret,
    lastAcceptedStep: null,
  });
  return { store, clock, deps };
};

const challengeFor = async (
  deps: Awaited<ReturnType<typeof createTwoFactorTestDependencies>>,
  purpose: 'totp' | 'enrollment' = 'totp',
) => {
  const created = await totpLoginChallengeCreate(deps, { userId, purpose });
  return created.challengeToken;
};

const codeAt = (step: number) =>
  totpCodeForStep(secret, step, webCryptoHmacSha1);

describe('totpLoginCodeVerify', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let currentStep: number;

  beforeEach(async () => {
    ctx = await setup();
    currentStep = totpStepAt(ctx.clock.now().getTime());
  });

  it('accepts the current-step code once, deletes the challenge, and records the step', async () => {
    const token = await challengeFor(ctx.deps);
    const code = await codeAt(currentStep);
    const result = await totpLoginCodeVerify(ctx.deps, {
      challengeToken: token,
      code,
    });
    expect(result).toEqual({ kind: 'verified', userId });
    expect(ctx.store.credentials.get(userId)?.lastAcceptedStep).toBe(
      currentStep,
    );
    expect(ctx.store.challenges.size).toBe(0);
    expect(ctx.store.auditLogs.map((log) => log.action)).toEqual([
      'auth.totp_login_succeeded',
    ]);
  });

  it('rejects the same code with a new challenge in the same step (replay)', async () => {
    const first = await challengeFor(ctx.deps);
    await totpLoginCodeVerify(ctx.deps, {
      challengeToken: first,
      code: await codeAt(currentStep),
    });
    const second = await challengeFor(ctx.deps);
    const result = await totpLoginCodeVerify(ctx.deps, {
      challengeToken: second,
      code: await codeAt(currentStep),
    });
    expect(result).toEqual({ kind: 'invalid_code' });
  });

  it('accepts a code from exactly the previous step once, then rejects it', async () => {
    const first = await challengeFor(ctx.deps);
    const previousCode = await codeAt(currentStep - 1);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: first,
        code: previousCode,
      }),
    ).toEqual({ kind: 'verified', userId });
    const second = await challengeFor(ctx.deps);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: second,
        code: previousCode,
      }),
    ).toEqual({ kind: 'invalid_code' });
  });

  it('rejects a code from two steps back', async () => {
    const token = await challengeFor(ctx.deps);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: token,
        code: await codeAt(currentStep - 2),
      }),
    ).toEqual({ kind: 'invalid_code' });
  });

  it('locks the user for fifteen minutes after five wrong codes across separate challenges', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const token = await challengeFor(ctx.deps);
      expect(
        await totpLoginCodeVerify(ctx.deps, {
          challengeToken: token,
          code: '000000',
        }),
      ).toEqual({ kind: 'invalid_code' });
    }
    const token = await challengeFor(ctx.deps);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: token,
        code: await codeAt(currentStep),
      }),
    ).toEqual({ kind: 'locked' });
    expect(ctx.store.credentials.get(userId)?.lastAcceptedStep).toBeNull();
    ctx.clock.advance(15);
    const afterLock = await challengeFor(ctx.deps);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: afterLock,
        code: await codeAt(totpStepAt(ctx.clock.now().getTime())),
      }),
    ).toEqual({ kind: 'verified', userId });
  });

  it('clears the failure count after a success', async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const token = await challengeFor(ctx.deps);
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: token,
        code: '000000',
      });
    }
    const good = await challengeFor(ctx.deps);
    await totpLoginCodeVerify(ctx.deps, {
      challengeToken: good,
      code: await codeAt(currentStep),
    });
    expect(ctx.store.guards.get(userId)?.failedAttemptCount ?? 0).toBe(0);
  });

  it('rejects an enrollment challenge', async () => {
    const token = await challengeFor(ctx.deps, 'enrollment');
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: token,
        code: await codeAt(currentStep),
      }),
    ).toEqual({ kind: 'invalid_challenge' });
  });

  it('rejects an expired challenge', async () => {
    const token = await challengeFor(ctx.deps);
    ctx.clock.advance(5);
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: token,
        code: await codeAt(currentStep),
      }),
    ).toEqual({ kind: 'invalid_challenge' });
  });

  it('rejects an unknown challenge token', async () => {
    expect(
      await totpLoginCodeVerify(ctx.deps, {
        challengeToken: 'unknown',
        code: '123456',
      }),
    ).toEqual({ kind: 'invalid_challenge' });
  });
});
