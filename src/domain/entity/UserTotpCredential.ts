export type UserTotpCredentialStatus = 'pending' | 'active';

export type UserTotpCredential = {
  userId: string;
  encryptedSecret: string;
  nonce: string;
  status: UserTotpCredentialStatus;
  lastAcceptedStep: number | null;
  createdAt: string;
  activatedAt: string | null;
};

export const totpEnrollmentValidityMilliseconds = 5 * 60 * 1000;
