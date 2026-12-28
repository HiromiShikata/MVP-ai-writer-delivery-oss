import { describe, expect, it } from 'vitest';
import {
  legalDocumentKindFromSlug,
  legalDocumentSlugs,
} from './legalDocumentSlug';

describe('legal document slugs', () => {
  it.each([
    ['terms', 'terms_of_service'],
    ['privacy', 'privacy_policy'],
    ['specified-commercial-transactions', 'specified_commercial_transactions'],
  ] as const)('maps %s to %s', (slug, kind) => {
    expect(legalDocumentKindFromSlug(slug)).toBe(kind);
    expect(legalDocumentSlugs[kind]).toBe(slug);
  });

  it.each(['unknown', '', 'terms_of_service'])(
    'returns null for an unknown slug: %s',
    (slug) => {
      expect(legalDocumentKindFromSlug(slug)).toBeNull();
    },
  );
});
