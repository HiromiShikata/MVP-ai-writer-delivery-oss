import type { TotpSecretCipher } from '../../domain/usecase/adapter-interface/TotpSecretCipher';

const aes256KeyByteLength = 32;
const gcmNonceByteLength = 12;

const toBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes));

const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

export const createWebCryptoAes256GcmCipher = async (
  keyBase64: string,
): Promise<TotpSecretCipher> => {
  const keyBytes = fromBase64(keyBase64);
  if (keyBytes.length !== aes256KeyByteLength)
    throw new Error('TOTP_ENCRYPTION_KEY must decode to 32 bytes');
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  return {
    encrypt: async (plaintext) => {
      const nonce = crypto.getRandomValues(new Uint8Array(gcmNonceByteLength));
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce },
        key,
        plaintext,
      );
      return {
        ciphertext: toBase64(new Uint8Array(ciphertext)),
        nonce: toBase64(nonce),
      };
    },
    decrypt: async (encrypted) =>
      new Uint8Array(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: fromBase64(encrypted.nonce) },
          key,
          fromBase64(encrypted.ciphertext),
        ),
      ),
  };
};
