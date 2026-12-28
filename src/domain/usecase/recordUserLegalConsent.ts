import {
  legalDocumentKinds,
  type LegalDocumentKind,
} from '../entity/LegalDocument';
import type { UserLegalDocument } from '../entity/UserLegalDocument';
import type { Clock } from './adapter-interface/Clock';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';
import { getCurrentLegalDocument } from './getCurrentLegalDocument';

export type RecordUserLegalConsentResult =
  | { kind: 'recorded'; consents: UserLegalDocument[] }
  | { kind: 'missing_published_document'; missingKinds: LegalDocumentKind[] };

export const recordUserLegalConsent = async (
  deps: {
    legalDocumentRepository: LegalDocumentRepository;
    clock: Clock;
    createId: () => string;
  },
  userId: string,
): Promise<RecordUserLegalConsentResult> => {
  const currentDocuments = await Promise.all(
    legalDocumentKinds.map((kind) =>
      getCurrentLegalDocument(
        {
          legalDocumentRepository: deps.legalDocumentRepository,
          clock: deps.clock,
        },
        kind,
      ),
    ),
  );
  const missingKinds = legalDocumentKinds.filter(
    (_, index) => currentDocuments[index] === null,
  );
  if (missingKinds.length > 0)
    return { kind: 'missing_published_document', missingKinds };
  const consentedAt = deps.clock.now().toISOString();
  const consents = currentDocuments.map((document) => ({
    id: deps.createId(),
    userId,
    legalDocumentId: document?.id as string,
    consentedAt,
  }));
  const storedConsents =
    await deps.legalDocumentRepository.saveUserLegalDocuments(consents);
  return { kind: 'recorded', consents: storedConsents };
};
