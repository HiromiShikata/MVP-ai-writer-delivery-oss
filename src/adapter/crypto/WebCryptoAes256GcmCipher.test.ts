import { describe, expect, it } from 'vitest';
import { createWebCryptoAes256GcmCipher } from './WebCryptoAes256GcmCipher';

const keyA = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)),
);
const keyB = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)),
);
const seed = new TextEncoder().encode('JBSWY3DPEHPK3PXP-seed-bytes!');

describe('createWebCryptoAes256GcmCipher', () => {
  it('round-trips a seed and stores a 12-byte nonce', async () => {
    const cipher = await createWebCryptoAes256GcmCipher(keyA);
    const encrypted = await cipher.encrypt(seed);
    expect(Buffer.from(encrypted.nonce, 'base64')).toHaveLength(12);
    expect(encrypted.ciphertext).not.toContain('JBSWY3DP');
    expect(await cipher.decrypt(encrypted)).toEqual(seed);
  });

  it('uses a fresh nonce for every encryption of the same seed', async () => {
    const cipher = await createWebCryptoAes256GcmCipher(keyA);
    const first = await cipher.encrypt(seed);
    const second = await cipher.encrypt(seed);
    expect(first.nonce).not.toBe(second.nonce);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('fails to decrypt with a different key', async () => {
    const encrypted = await (
      await createWebCryptoAes256GcmCipher(keyA)
    ).encrypt(seed);
    await expect(
      (await createWebCryptoAes256GcmCipher(keyB)).decrypt(encrypted),
    ).rejects.toThrow();
  });

  it('rejects a key that is not 32 bytes', async () => {
    await expect(
      createWebCryptoAes256GcmCipher(btoa('too-short')),
    ).rejects.toThrow();
  });
});
