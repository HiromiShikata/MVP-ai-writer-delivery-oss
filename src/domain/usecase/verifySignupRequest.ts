import {
  legalDocumentKinds,
  type LegalDocumentKind,
} from '../entity/LegalDocument';
import type { SignupConsentVersions } from '../entity/SignupRequest';
import type { UserLegalDocument } from '../entity/UserLegalDocument';
import type { Clock } from './adapter-interface/Clock';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';
import type { SignupRequestRepository } from './adapter-interface/repository/SignupRequestRepository';

export type VerifySignupRequestResult =
  | { kind: 'verified'; tenantSlug: string; sessionToken: string }
  | { kind: 'invalid_token' }
  | { kind: 'email_already_registered' }
  | { kind: 'legal_document_version_changed' };

export const signupSessionValidityMilliseconds = 24 * 60 * 60 * 1000;

const consentVersionKeys: Record<
  LegalDocumentKind,
  keyof SignupConsentVersions
> = {
  terms_of_service: 'termsOfServiceVersion',
  privacy_policy: 'privacyPolicyVersion',
  specified_commercial_transactions: 'specifiedCommercialTransactionsVersion',
};

const tenantSlugFromId = (id: string): string =>
  `t-${id.replace(/-/g, '').slice(0, 12)}`;

export const verifySignupRequest = async (
  deps: {
    signupRequestRepository: SignupRequestRepository;
    legalDocumentRepository: LegalDocumentRepository;
    clock: Clock;
    createId: () => string;
    ownerPermissionCodes: readonly string[];
    digestSignupToken: (token: string) => Promise<string>;
  },
  token: string,
): Promise<VerifySignupRequestResult> => {
  const now = deps.clock.now();
  const request =
    token === ''
      ? null
      : await deps.signupRequestRepository.findPendingSignupRequestByTokenHash(
          await deps.digestSignupToken(token),
        );
  if (request === null || request.expiresAt <= now.toISOString())
    return { kind: 'invalid_token' };
  if (await deps.signupRequestRepository.isEmailRegistered(request.email))
    return { kind: 'email_already_registered' };

  const consents: UserLegalDocument[] = [];
  const userId = deps.createId();
  for (const kind of legalDocumentKinds) {
    const version = request.consent[consentVersionKeys[kind]];
    const document = (await deps.legalDocumentRepository.listByKind(kind)).find(
      (candidate) => candidate.version === version,
    );
    if (!document) return { kind: 'legal_document_version_changed' };
    consents.push({
      id: deps.createId(),
      userId,
      legalDocumentId: document.id,
      consentedAt: request.consentedAt,
    });
  }

  const tenantId = deps.createId();
  const ownerRoleId = deps.createId();
  const sessionToken = deps.createId();
  const tenantSlug = tenantSlugFromId(tenantId);
  const saved = await deps.signupRequestRepository.saveSignupVerification({
    verifiedAt: now.toISOString(),
    tokenHash: request.tokenHash,
    tenant: {
      id: tenantId,
      name: request.tenantName,
      slug: tenantSlug,
      status: 'unpaid',
      requireTotp: false,
    },
    ownerRole: {
      id: ownerRoleId,
      tenantId,
      name: 'Owner',
      permissions: deps.ownerPermissionCodes,
    },
    user: {
      id: userId,
      email: request.email,
      name: request.ownerName,
      passwordHash: request.passwordHash,
      status: 'active',
    },
    userRole: { userId, roleId: ownerRoleId },
    legalConsents: consents,
    session: {
      token: sessionToken,
      userId,
      expiresAt: new Date(
        now.getTime() + signupSessionValidityMilliseconds,
      ).toISOString(),
    },
  });
  if (saved === 'already_verified') return { kind: 'invalid_token' };
  return { kind: 'verified', tenantSlug, sessionToken };
};
