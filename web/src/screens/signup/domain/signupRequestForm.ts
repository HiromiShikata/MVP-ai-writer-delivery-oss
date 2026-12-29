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
  passwordConfirmation: string;
  termsOfServiceAgreed: boolean;
  privacyPolicyAgreed: boolean;
  specifiedCommercialTransactionsAgreed: boolean;
};

export type SignupRequestSubmissionState =
  | { kind: 'editing' }
  | { kind: 'submitting' }
  | { kind: 'sent' }
  | { kind: 'failed'; message: string };

export const validateSignupRequestForm = (
  values: SignupRequestFormValues,
): string | null => {
  if (values.password !== values.passwordConfirmation)
    return 'パスワードが一致しません';
  if (
    !values.termsOfServiceAgreed ||
    !values.privacyPolicyAgreed ||
    !values.specifiedCommercialTransactionsAgreed
  )
    return '3つの同意にチェックしてください';
  return null;
};
