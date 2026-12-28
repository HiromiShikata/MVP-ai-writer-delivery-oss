export const legalDocumentKinds = [
  'terms_of_service',
  'privacy_policy',
  'specified_commercial_transactions',
] as const;

export type LegalDocumentKind = (typeof legalDocumentKinds)[number];

export type LegalDocument = {
  id: string;
  kind: LegalDocumentKind;
  version: number;
  body: string;
  effectiveFrom: string;
};
