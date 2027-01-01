export type SignupConsentVersions = {
  termsOfServiceVersion: number;
  privacyPolicyVersion: number;
  specifiedCommercialTransactionsVersion: number;
};

export type SignupRequestFormValues = {
  ownerName: string;
  email: string;
  tenantName: string;
  password: string;
  termsOfServiceAgreed: boolean;
  privacyPolicyAgreed: boolean;
  specifiedCommercialTransactionsAgreed: boolean;
};

export type SignupRequestSubmissionState =
  | { kind: 'loading' }
  | { kind: 'editing' }
  | { kind: 'submitting' }
  | { kind: 'sent'; email: string }
  | { kind: 'failed'; message: string };

export const validateSignupRequestForm = (
  values: SignupRequestFormValues,
): string | null => {
  if (
    !values.termsOfServiceAgreed ||
    !values.privacyPolicyAgreed ||
    !values.specifiedCommercialTransactionsAgreed
  )
    return '3つの同意にチェックしてください';
  return null;
};
