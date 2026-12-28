import type { LegalDocumentKind } from '../../../../src/domain/entity/LegalDocument';

export type LegalDocumentResponse = {
  kind: LegalDocumentKind;
  document: { version: number; body: string; effectiveFrom: string } | null;
};

export type LegalDocumentState =
  | { kind: 'loading' }
  | {
      kind: 'published';
      document: NonNullable<LegalDocumentResponse['document']>;
    }
  | { kind: 'not-published' }
  | { kind: 'failed' }
  | { kind: 'not-found' };
