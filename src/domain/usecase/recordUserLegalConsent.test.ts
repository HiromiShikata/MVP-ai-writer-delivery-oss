import { describe, expect, it } from 'vitest';
import type { LegalDocument } from '../entity/LegalDocument';
import type { UserLegalDocument } from '../entity/UserLegalDocument';
import { FakeClock } from '../../testing/fakes';
import { recordUserLegalConsent } from './recordUserLegalConsent';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';

const publishedDocuments: LegalDocument[] = [
  {
    id: 'terms-v2',
    kind: 'terms_of_service',
    version: 2,
    body: 'Terms',
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'privacy-v3',
    kind: 'privacy_policy',
    version: 3,
    body: 'Privacy',
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'specified-v1',
    kind: 'specified_commercial_transactions',
    version: 1,
    body: 'Specified',
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
];

function repositoryFor(
  documents: LegalDocument[],
  saved: UserLegalDocument[],
): LegalDocumentRepository {
  return {
    listByKind: async (kind) =>
      documents.filter((document) => document.kind === kind),
    saveUserLegalDocuments: async (records) => {
      for (const record of records) {
        if (
          !saved.some(
            (stored) =>
              stored.userId === record.userId &&
              stored.legalDocumentId === record.legalDocumentId,
          )
        )
          saved.push(record);
      }
      return records.map(
        (record) =>
          saved.find(
            (stored) =>
              stored.userId === record.userId &&
              stored.legalDocumentId === record.legalDocumentId,
          ) as UserLegalDocument,
      );
    },
  };
}

describe('recordUserLegalConsent', () => {
  it('records consent for the current document of every kind in kind order', async () => {
    const saved: UserLegalDocument[] = [];
    const clock = new FakeClock('2026-02-03T04:05:06.000Z');

    const result = await recordUserLegalConsent(
      {
        legalDocumentRepository: repositoryFor(publishedDocuments, saved),
        clock,
        createId: (() => {
          let sequence = 0;
          return () => `consent-${++sequence}`;
        })(),
      },
      'user-1',
    );

    const expected = [
      {
        id: 'consent-1',
        userId: 'user-1',
        legalDocumentId: 'terms-v2',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
      {
        id: 'consent-2',
        userId: 'user-1',
        legalDocumentId: 'privacy-v3',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
      {
        id: 'consent-3',
        userId: 'user-1',
        legalDocumentId: 'specified-v1',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
    ];

    expect(result).toEqual({ kind: 'recorded', consents: expected });
    expect(saved).toEqual(expected);
  });

  it('reports every missing kind without saving any consent', async () => {
    const saved: UserLegalDocument[] = [];
    const documents = publishedDocuments.filter(
      ({ kind }) => kind === 'terms_of_service',
    );

    const result = await recordUserLegalConsent(
      {
        legalDocumentRepository: repositoryFor(documents, saved),
        clock: new FakeClock('2026-02-03T04:05:06.000Z'),
        createId: () => 'must-not-be-created',
      },
      'user-1',
    );

    expect(result).toEqual({
      kind: 'missing_published_document',
      missingKinds: ['privacy_policy', 'specified_commercial_transactions'],
    });
    expect(saved).toEqual([]);
  });

  it('returns the records already stored for repeated consent', async () => {
    const saved: UserLegalDocument[] = [];
    let sequence = 0;
    const repository = repositoryFor(publishedDocuments, saved);
    const dependencies = {
      legalDocumentRepository: repository,
      clock: new FakeClock('2026-02-03T04:05:06.000Z'),
      createId: () => `consent-${++sequence}`,
    };

    const first = await recordUserLegalConsent(dependencies, 'user-1');
    const second = await recordUserLegalConsent(dependencies, 'user-1');

    expect(first).toEqual({ kind: 'recorded', consents: saved });
    expect(second).toEqual({ kind: 'recorded', consents: saved });
    expect(saved).toEqual([
      {
        id: 'consent-1',
        userId: 'user-1',
        legalDocumentId: 'terms-v2',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
      {
        id: 'consent-2',
        userId: 'user-1',
        legalDocumentId: 'privacy-v3',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
      {
        id: 'consent-3',
        userId: 'user-1',
        legalDocumentId: 'specified-v1',
        consentedAt: '2026-02-03T04:05:06.000Z',
      },
    ]);
  });
});
