import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../testing/fakes';
import {
  createTwoFactorTestDependencies,
  InMemoryTwoFactorStore,
  seedActiveTotpCredential,
} from '../../testing/twoFactorFakes';
import { base32Decode } from '../entity/Base32';
import { userTotpCredentialCreate } from './userTotpCredentialCreate';

const userId = 'user-1';
const email = 'owner@example.test';

const setup = async () => {
  const store = new InMemoryTwoFactorStore();
  const clock = new FakeClock('2026-12-24T00:00:00.000Z');
  return {
    store,
    clock,
    deps: await createTwoFactorTestDependencies(store, clock),
  };
};

describe('userTotpCredentialCreate', () => {
  it('stores a pending encrypted secret and renders the otpauth URI only into the local QR', async () => {
    const { store, deps } = await setup();
    const rendered: string[] = [];
    const result = await userTotpCredentialCreate(
      {
        ...deps,
        qrCodeRenderer: (text) => (
          rendered.push(text),
          `<svg>${text.length}</svg>`
        ),
      },
      { userId, accountEmail: email },
    );
    expect(result).toEqual({
      kind: 'created',
      qrSvg: expect.stringContaining('<svg>'),
      expiresAt: '2026-12-24T00:05:00.000Z',
    });
    expect(rendered).toHaveLength(1);
    const uri = new URL(rendered[0]);
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.host).toBe('totp');
    expect(uri.searchParams.get('issuer')).toBe('AI Writer Delivery');
    expect(uri.searchParams.get('algorithm')).toBe('SHA1');
    expect(uri.searchParams.get('digits')).toBe('6');
    expect(uri.searchParams.get('period')).toBe('30');
    const secret = uri.searchParams.get('secret') ?? '';
    expect(base32Decode(secret)).toHaveLength(20);
    const stored = store.credentials.get(userId);
    expect(stored?.status).toBe('pending');
    expect(stored?.encryptedSecret).not.toContain(secret);
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('refuses to start a second enrollment when a factor is already active', async () => {
    const { store, deps } = await setup();
    await seedActiveTotpCredential(deps, {
      userId,
      secret: new Uint8Array(20).fill(1),
      lastAcceptedStep: 5,
    });
    const before = store.credentials.get(userId);
    expect(
      await userTotpCredentialCreate(deps, { userId, accountEmail: email }),
    ).toEqual({
      kind: 'already_enrolled',
    });
    expect(store.credentials.get(userId)).toEqual(before);
  });

  it('replaces an earlier pending enrollment with a new secret', async () => {
    const { store, deps } = await setup();
    await userTotpCredentialCreate(deps, { userId, accountEmail: email });
    const first = store.credentials.get(userId)?.encryptedSecret;
    await userTotpCredentialCreate(deps, { userId, accountEmail: email });
    expect(store.credentials.get(userId)?.status).toBe('pending');
    expect(store.credentials.get(userId)?.encryptedSecret).not.toBe(first);
  });
});
