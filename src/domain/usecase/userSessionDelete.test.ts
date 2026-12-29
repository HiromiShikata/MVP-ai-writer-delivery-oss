import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
} from '../../testing/twoFactorFakes';
import { totpLoginChallengeCreate } from './totpLoginChallengeCreate';
import { userSessionDelete } from './userSessionDelete';

describe('userSessionDelete (used by password reset and Owner reset)', () => {
  it('revokes every session and outstanding challenge of the user and keeps the active factor', async () => {
    const store = new InMemoryTwoFactorStore();
    const deps = await createTwoFactorTestDependencies(
      store,
      new FakeClock('2026-12-24T00:00:00.000Z'),
    );
    await seedActiveTotpCredential(deps, {
      userId: 'user-1',
      secret: new Uint8Array(20),
      lastAcceptedStep: 1,
    });
    store.sessions.push(
      { token: 'a', userId: 'user-1' },
      { token: 'b', userId: 'user-1' },
      { token: 'c', userId: 'user-2' },
    );
    await totpLoginChallengeCreate(deps, { userId: 'user-1', purpose: 'totp' });
    await totpLoginChallengeCreate(deps, { userId: 'user-2', purpose: 'totp' });

    await userSessionDelete(deps, 'user-1');

    expect(store.sessions.map((s) => s.token)).toEqual(['c']);
    expect([...store.challenges.values()].map((c) => c.userId)).toEqual([
      'user-2',
    ]);
    expect(store.credentials.get('user-1')?.status).toBe('active');
  });
});
