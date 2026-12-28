import type {
  LegalDocument,
  LegalDocumentKind,
} from '../../../entity/LegalDocument';
import type { UserLegalDocument } from '../../../entity/UserLegalDocument';

export type LegalDocumentRepository = {
  listByKind(kind: LegalDocumentKind): Promise<LegalDocument[]>;
  saveUserLegalDocuments(
    records: UserLegalDocument[],
  ): Promise<UserLegalDocument[]>;
};
