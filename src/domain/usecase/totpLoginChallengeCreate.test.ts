import { describe, expect, it } from 'vitest';
import { webCryptoSha256Hex } from '../../adapter/crypto/WebCryptoSha256Hex';
import { FakeClock } from '../../testing/fakes';
import {
  createInMemoryTotpLoginChallengeRepository,
  InMemoryTwoFactorStore,
} from '../../testing/twoFactorFakes';
import { totpLoginChallengeCreate } from './totpLoginChallengeCreate';

describe('totpLoginChallengeCreate', () => {
  it('stores only the hash of a five-minute challenge and returns the raw token once', async () => {
    const store = new InMemoryTwoFactorStore();
    const clock = new FakeClock('2026-12-24T00:00:00.000Z');
    const result = await totpLoginChallengeCreate(
      {
        challengeRepository: createInMemoryTotpLoginChallengeRepository(store),
        digestToken: webCryptoSha256Hex,
        createToken: () => 'raw-challenge-token',
        clock,
      },
      { userId: 'user-1', purpose: 'totp' },
    );
    expect(result).toEqual({
      challengeToken: 'raw-challenge-token',
      expiresAt: '2026-12-24T00:05:00.000Z',
    });
    const digest = await webCryptoSha256Hex('raw-challenge-token');
    expect(store.challenges.get(digest)).toEqual({
      tokenHash: digest,
      userId: 'user-1',
      purpose: 'totp',
      expiresAt: '2026-12-24T00:05:00.000Z',
    });
    expect(JSON.stringify([...store.challenges.values()])).not.toContain(
      'raw-challenge-token',
    );
  });
});
