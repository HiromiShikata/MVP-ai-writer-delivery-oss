import { describe, expect, it } from 'vitest';
import { webCryptoHmacSha1 } from './webCryptoHmacSha1';

const toHex = (bytes: Uint8Array) =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

describe('webCryptoHmacSha1', () => {
  it('matches the RFC 2202 HMAC-SHA1 test case 2', async () => {
    const digest = await webCryptoHmacSha1(
      new TextEncoder().encode('Jefe'),
      new TextEncoder().encode('what do ya want for nothing?'),
    );
    expect(toHex(digest)).toBe('effcdf6ae5eb2fa2d27416d5f184df9c259a7c79');
  });
});
