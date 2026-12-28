import type { D1Database } from '@cloudflare/workers-types';
import type {
  LegalDocument,
  LegalDocumentKind,
} from '../../domain/entity/LegalDocument';
import type { UserLegalDocument } from '../../domain/entity/UserLegalDocument';
import type { LegalDocumentRepository } from '../../domain/usecase/adapter-interface/repository/LegalDocumentRepository';

type LegalDocumentRow = {
  id: string;
  kind: LegalDocumentKind;
  version: number;
  body: string;
  effective_from: string;
};

type UserLegalDocumentRow = {
  id: string;
  user_id: string;
  legal_document_id: string;
  consented_at: string;
};

export class D1LegalDocumentRepository implements LegalDocumentRepository {
  public constructor(private readonly database: D1Database) {}

  public async listByKind(kind: LegalDocumentKind): Promise<LegalDocument[]> {
    const rows = await this.database
      .prepare(
        'SELECT id,kind,version,body,effective_from FROM LegalDocument WHERE kind=?',
      )
      .bind(kind)
      .all<LegalDocumentRow>();
    return rows.results.map((row) => ({
      id: row.id,
      kind: row.kind,
      version: row.version,
      body: row.body,
      effectiveFrom: row.effective_from,
    }));
  }

  public async saveUserLegalDocuments(
    records: UserLegalDocument[],
  ): Promise<UserLegalDocument[]> {
    await this.database.batch(
      records.map((record) =>
        this.database
          .prepare(
            'INSERT OR IGNORE INTO UserLegalDocument (id,user_id,legal_document_id,consented_at) VALUES (?,?,?,?)',
          )
          .bind(
            record.id,
            record.userId,
            record.legalDocumentId,
            record.consentedAt,
          ),
      ),
    );
    return Promise.all(
      records.map(async (record) => {
        const row = await this.database
          .prepare(
            'SELECT id,user_id,legal_document_id,consented_at FROM UserLegalDocument WHERE user_id=? AND legal_document_id=?',
          )
          .bind(record.userId, record.legalDocumentId)
          .first<UserLegalDocumentRow>();
        return {
          id: String(row?.id),
          userId: String(row?.user_id),
          legalDocumentId: String(row?.legal_document_id),
          consentedAt: String(row?.consented_at),
        };
      }),
    );
  }
}
