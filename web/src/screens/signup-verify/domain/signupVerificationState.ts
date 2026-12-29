export type SignupVerificationState =
  | { kind: 'verifying' }
  | { kind: 'completed'; tenantSlug: string }
  | { kind: 'invalid_token' }
  | { kind: 'email_already_registered' }
  | { kind: 'legal_document_version_changed' }
  | { kind: 'failed' };
