export type EncryptedTotpSecret = {
  ciphertext: string;
  nonce: string;
};

export type TotpSecretCipher = {
  encrypt(plaintext: Uint8Array): Promise<EncryptedTotpSecret>;
  decrypt(encrypted: EncryptedTotpSecret): Promise<Uint8Array>;
};
