import type { LegalDocumentKind } from '../../../src/domain/entity/LegalDocument';

export const legalDocumentSlugs: Record<LegalDocumentKind, string> = {
  terms_of_service: 'terms',
  privacy_policy: 'privacy',
  specified_commercial_transactions: 'specified-commercial-transactions',
};

export const legalDocumentTitles: Record<LegalDocumentKind, string> = {
  terms_of_service: '利用規約',
  privacy_policy: 'プライバシーポリシー',
  specified_commercial_transactions: '特定商取引法に基づく表記',
};

export const legalDocumentKindFromSlug = (
  slug: string,
): LegalDocumentKind | null =>
  (Object.entries(legalDocumentSlugs).find(
    ([, value]) => value === slug,
  )?.[0] as LegalDocumentKind | undefined) ?? null;
