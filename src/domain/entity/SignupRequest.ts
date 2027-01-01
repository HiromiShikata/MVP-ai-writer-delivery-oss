export type SignupRequestStatus = 'pending' | 'verified' | 'registered';

export type SignupConsentVersions = {
  termsOfServiceVersion: number;
  privacyPolicyVersion: number;
  specifiedCommercialTransactionsVersion: number;
};

export type SignupRequest = {
  tokenHash: string;
  email: string;
  ownerName: string;
  tenantName: string;
  passwordHash: string;
  consent: SignupConsentVersions;
  requestedAt: string;
  clientIp: string;
  consentedAt: string;
  expiresAt: string;
  status: SignupRequestStatus;
  verifiedAt: string | null;
};
