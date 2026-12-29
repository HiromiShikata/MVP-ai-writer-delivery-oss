import { base32Encode } from '../entity/Base32';
import { totpEnrollmentValidityMilliseconds } from '../entity/UserTotpCredential';
import type { Clock } from './adapter-interface/Clock';
import type { QrCodeRenderer } from './adapter-interface/QrCodeRenderer';
import type { RandomBytes } from './adapter-interface/RandomBytes';
import type { TotpSecretCipher } from './adapter-interface/TotpSecretCipher';
import type { UserTotpCredentialRepository } from './adapter-interface/repository/UserTotpCredentialRepository';

export const totpSecretByteLength = 20;

export type UserTotpCredentialCreateDependencies = {
  credentialRepository: Pick<
    UserTotpCredentialRepository,
    'findByUserId' | 'savePending'
  >;
  cipher: TotpSecretCipher;
  randomBytes: RandomBytes;
  clock: Clock;
  qrCodeRenderer: QrCodeRenderer;
  issuer: string;
};

export type UserTotpCredentialCreateResult =
  | { kind: 'created'; qrSvg: string; expiresAt: string }
  | { kind: 'already_enrolled' };

export const otpauthUriFor = (input: {
  issuer: string;
  accountEmail: string;
  secretBase32: string;
}): string => {
  const issuer = encodeURIComponent(input.issuer);
  return `otpauth://totp/${issuer}:${encodeURIComponent(input.accountEmail)}?secret=${input.secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
};

export const userTotpCredentialCreate = async (
  dependencies: UserTotpCredentialCreateDependencies,
  input: { userId: string; accountEmail: string },
): Promise<UserTotpCredentialCreateResult> => {
  const existing = await dependencies.credentialRepository.findByUserId(
    input.userId,
  );
  if (existing?.status === 'active') return { kind: 'already_enrolled' };
  const secret = dependencies.randomBytes(totpSecretByteLength);
  const encrypted = await dependencies.cipher.encrypt(secret);
  const createdAt = dependencies.clock.now().toISOString();
  await dependencies.credentialRepository.savePending({
    userId: input.userId,
    encryptedSecret: encrypted.ciphertext,
    nonce: encrypted.nonce,
    status: 'pending',
    lastAcceptedStep: null,
    createdAt,
    activatedAt: null,
  });
  const uri = otpauthUriFor({
    issuer: dependencies.issuer,
    accountEmail: input.accountEmail,
    secretBase32: base32Encode(secret),
  });
  return {
    kind: 'created',
    qrSvg: dependencies.qrCodeRenderer(uri),
    expiresAt: new Date(
      Date.parse(createdAt) + totpEnrollmentValidityMilliseconds,
    ).toISOString(),
  };
};
