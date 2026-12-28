import type { LegalDocument, LegalDocumentKind } from '../entity/LegalDocument';
import type { Clock } from './adapter-interface/Clock';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';

export const getCurrentLegalDocument = async (
  deps: { legalDocumentRepository: LegalDocumentRepository; clock: Clock },
  kind: LegalDocumentKind,
): Promise<LegalDocument | null> => {
  const now = deps.clock.now().getTime();
  const documents = await deps.legalDocumentRepository.listByKind(kind);
  const currentDocuments = documents.filter((document) => {
    const effectiveTime = Date.parse(document.effectiveFrom);
    if (Number.isNaN(effectiveTime)) throw new Error('Invalid effectiveFrom');
    return effectiveTime <= now;
  });
  return currentDocuments.reduce<LegalDocument | null>(
    (current, document) =>
      current === null || document.version > current.version
        ? document
        : current,
    null,
  );
};
