import { describe, expect, it } from 'vitest';
import type { LegalDocument } from '../entity/LegalDocument';
import { FakeClock } from '../../testing/fakes';
import { getCurrentLegalDocument } from './getCurrentLegalDocument';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';

const documentFor = (
  version: number,
  effectiveFrom: string,
  id = `terms-${version}`,
): LegalDocument => ({
  id,
  kind: 'terms_of_service',
  version,
  body: `Terms ${version}`,
  effectiveFrom,
});

describe('getCurrentLegalDocument', () => {
  it.each([
    {
      name: 'includes a document effective exactly now',
      now: '2026-01-01T00:00:00.000Z',
      documents: [documentFor(1, '2026-01-01T00:00:00.000Z')],
      expectedId: 'terms-1',
    },
    {
      name: 'excludes a document effective after now',
      now: '2026-01-01T00:00:00.000Z',
      documents: [documentFor(1, '2026-01-01T00:00:00.001Z')],
      expectedId: null,
    },
    {
      name: 'selects a document effective before now',
      now: '2026-01-02T00:00:00.000Z',
      documents: [documentFor(1, '2026-01-01T00:00:00.000Z')],
      expectedId: 'terms-1',
    },
    {
      name: 'selects the highest version among published documents',
      now: '2026-01-03T00:00:00.000Z',
      documents: [
        documentFor(1, '2026-01-01T00:00:00.000Z'),
        documentFor(3, '2026-01-03T00:00:00.000Z'),
        documentFor(2, '2026-01-02T00:00:00.000Z'),
      ],
      expectedId: 'terms-3',
    },
    {
      name: 'returns null when every version is in the future',
      now: '2026-01-01T00:00:00.000Z',
      documents: [
        documentFor(1, '2026-01-02T00:00:00.000Z'),
        documentFor(2, '2026-01-03T00:00:00.000Z'),
      ],
      expectedId: null,
    },
  ])('$name', async ({ now, documents, expectedId }) => {
    const repository: LegalDocumentRepository = {
      listByKind: async () => documents,
      saveUserLegalDocuments: async () => undefined,
    };

    const result = await getCurrentLegalDocument(
      { legalDocumentRepository: repository, clock: new FakeClock(now) },
      'terms_of_service',
    );

    expect(result?.id ?? null).toBe(expectedId);
  });

  it('throws when a candidate has an unparseable effective time', async () => {
    const repository: LegalDocumentRepository = {
      listByKind: async () => [documentFor(1, 'not-a-date')],
      saveUserLegalDocuments: async () => undefined,
    };

    await expect(
      getCurrentLegalDocument(
        {
          legalDocumentRepository: repository,
          clock: new FakeClock('2026-01-01T00:00:00.000Z'),
        },
        'terms_of_service',
      ),
    ).rejects.toThrow(Error);
  });
});
