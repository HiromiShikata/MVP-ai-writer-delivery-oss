export const webCryptoRandomBytes = (length: number): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(length));
