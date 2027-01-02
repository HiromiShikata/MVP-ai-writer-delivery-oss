import { webCryptoHmacSha1 } from '../adapter/crypto/webCryptoHmacSha1';
import { webCryptoRandomBytes } from '../adapter/crypto/webCryptoRandomBytes';
import { webCryptoSha256Hex } from '../adapter/crypto/WebCryptoSha256Hex';
import { createWebCryptoAes256GcmCipher } from '../adapter/crypto/WebCryptoAes256GcmCipher';
import { normalizeRecoveryCode } from '../domain/entity/UserRecoveryCode';
import type {
  AuditLogEntry,
  AuditLogRepository,
} from '../domain/usecase/adapter-interface/repository/AuditLogRepository';
import type { SessionRepository } from '../domain/usecase/adapter-interface/repository/SessionRepository';
import type { TenantRepository } from '../domain/usecase/adapter-interface/repository/TenantRepository';
import type { TotpLoginChallengeRepository } from '../domain/usecase/adapter-interface/repository/TotpLoginChallengeRepository';
import type { UserTotpCredentialRepository } from '../domain/usecase/adapter-interface/repository/UserTotpCredentialRepository';
import type { UserRecoveryCode } from '../domain/entity/UserRecoveryCode';
import type { UserTotpAttemptGuard } from '../domain/entity/UserTotpAttemptGuard';
import type { UserTotpCredential } from '../domain/entity/UserTotpCredential';
import type { TotpLoginChallenge } from '../domain/entity/TotpLoginChallenge';
import type { Tenant } from '../domain/entity/Tenant';

export type FakeMembership = {
  userId: string;
  tenantId: string;
  active: boolean;
};

export class InMemoryTwoFactorStore {
  public credentials = new Map<string, UserTotpCredential>();
  public recoveryCodes: UserRecoveryCode[] = [];
  public guards = new Map<string, UserTotpAttemptGuard>();
  public challenges = new Map<string, TotpLoginChallenge>();
  public sessions: { token: string; userId: string }[] = [];
  public auditLogs: AuditLogEntry[] = [];
  public memberships: FakeMembership[] = [];
  public tenants = new Map<string, Tenant>();
}

export const createInMemoryUserTotpCredentialRepository = (
  store: InMemoryTwoFactorStore,
): UserTotpCredentialRepository => ({
  findByUserId: async (userId) => store.credentials.get(userId) ?? null,
  savePending: async (credential) => {
    const existing = store.credentials.get(credential.userId);
    if (existing && existing.status === 'active')
      throw new Error(
        'active credential must not be replaced by a pending one',
      );
    store.credentials.set(credential.userId, credential);
  },
  activate: async ({
    userId,
    activatedAt,
    lastAcceptedStep,
    recoveryCodes,
  }) => {
    const existing = store.credentials.get(userId);
    if (!existing || existing.status !== 'pending') return false;
    store.credentials.set(userId, {
      ...existing,
      status: 'active',
      activatedAt,
      lastAcceptedStep,
    });
    store.recoveryCodes = [
      ...store.recoveryCodes.filter((code) => code.userId !== userId),
      ...recoveryCodes,
    ];
    return true;
  },
  recordAcceptedStep: async (userId, step) => {
    const existing = store.credentials.get(userId);
    if (
      !existing ||
      existing.status !== 'active' ||
      (existing.lastAcceptedStep !== null && existing.lastAcceptedStep >= step)
    )
      return false;
    store.credentials.set(userId, { ...existing, lastAcceptedStep: step });
    return true;
  },
  deleteByUserId: async (userId) => {
    store.credentials.delete(userId);
    store.recoveryCodes = store.recoveryCodes.filter(
      (code) => code.userId !== userId,
    );
  },
  countUnusedRecoveryCodes: async (userId) =>
    store.recoveryCodes.filter(
      (code) => code.userId === userId && code.usedAt === null,
    ).length,
  replaceRecoveryCodes: async (userId, recoveryCodes) => {
    store.recoveryCodes = [
      ...store.recoveryCodes.filter((code) => code.userId !== userId),
      ...recoveryCodes,
    ];
  },
  consumeRecoveryCode: async (userId, codeHash, usedAt) => {
    const found = store.recoveryCodes.find(
      (code) =>
        code.userId === userId &&
        code.codeHash === codeHash &&
        code.usedAt === null,
    );
    if (!found) return false;
    found.usedAt = usedAt;
    return true;
  },
  findAttemptGuard: async (userId) => store.guards.get(userId) ?? null,
  saveAttemptGuard: async (guard) => {
    store.guards.set(guard.userId, guard);
  },
  recordAttemptFailure: async ({
    userId,
    nowIso,
    failureLimit,
    lockedUntil,
  }) => {
    const current = store.guards.get(userId) ?? null;
    const failedAttemptCount = (current?.failedAttemptCount ?? 0) + 1;
    store.guards.set(
      userId,
      failedAttemptCount < failureLimit
        ? {
            userId,
            failedAttemptCount,
            lockedUntil: current?.lockedUntil ?? null,
            updatedAt: nowIso,
          }
        : { userId, failedAttemptCount: 0, lockedUntil, updatedAt: nowIso },
    );
  },
  findUnenrolledMemberUserIds: async (tenantId) =>
    store.memberships
      .filter(
        (m) =>
          m.tenantId === tenantId &&
          m.active &&
          store.credentials.get(m.userId)?.status !== 'active',
      )
      .map((m) => m.userId),
});

export const createInMemoryTotpLoginChallengeRepository = (
  store: InMemoryTwoFactorStore,
): TotpLoginChallengeRepository => ({
  save: async (challenge) => {
    store.challenges.set(challenge.tokenHash, challenge);
  },
  findByTokenHash: async (tokenHash) => store.challenges.get(tokenHash) ?? null,
  deleteByTokenHash: async (tokenHash) => {
    store.challenges.delete(tokenHash);
  },
  deleteByUserId: async (userId) => {
    for (const [key, challenge] of store.challenges)
      if (challenge.userId === userId) store.challenges.delete(key);
  },
});

export const createInMemorySessionRepository = (
  store: InMemoryTwoFactorStore,
): SessionRepository => ({
  deleteByUserIds: async (userIds) => {
    store.sessions = store.sessions.filter(
      (session) => !userIds.includes(session.userId),
    );
  },
});

export const createInMemoryAuditLogRepository = (
  store: InMemoryTwoFactorStore,
): AuditLogRepository => ({
  record: async (entry) => {
    store.auditLogs.push(entry);
  },
});

export const createInMemoryTenantRepository = (
  store: InMemoryTwoFactorStore,
): TenantRepository => ({
  findBySlug: async (slug) =>
    [...store.tenants.values()].find((tenant) => tenant.slug === slug) ?? null,
  updateStatus: async (id, status) => {
    const tenant = store.tenants.get(id);
    if (tenant) store.tenants.set(id, { ...tenant, status });
  },
  updateRequireTotp: async (tenantId, requireTotp) => {
    const tenant = store.tenants.get(tenantId);
    if (tenant) store.tenants.set(tenantId, { ...tenant, requireTotp });
  },
  findActiveTenantIdsByUserId: async (userId) => [
    ...new Set(
      store.memberships
        .filter((m) => m.userId === userId && m.active)
        .map((m) => m.tenantId),
    ),
  ],
  findTotpRequiredSlugsByUserId: async (userId) =>
    store.memberships
      .filter((m) => m.userId === userId && m.active)
      .map((m) => store.tenants.get(m.tenantId))
      .filter((tenant): tenant is Tenant => Boolean(tenant?.requireTotp))
      .map((tenant) => tenant.slug),
  hasActiveMembership: async (userId, tenantId) =>
    store.memberships.some(
      (m) => m.userId === userId && m.tenantId === tenantId && m.active,
    ),
  findMemberTotpStatuses: async () => {
    throw new Error(
      'member names are not held by InMemoryTwoFactorStore; use the D1 route test',
    );
  },
});

export const testTotpEncryptionKeyBase64 = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);

export const testPasswordHash = (password: string) => `hash:${password}`;

export const verifyTestPassword = async (plain: string, stored: string) =>
  stored === testPasswordHash(plain);

export const createTwoFactorTestDependencies = async (
  store: InMemoryTwoFactorStore,
  clock: { now(): Date },
) => {
  let tokenCounter = 0;
  return {
    store,
    clock,
    credentialRepository: createInMemoryUserTotpCredentialRepository(store),
    challengeRepository: createInMemoryTotpLoginChallengeRepository(store),
    sessionRepository: createInMemorySessionRepository(store),
    tenantRepository: createInMemoryTenantRepository(store),
    auditLogRepository: createInMemoryAuditLogRepository(store),
    digestToken: webCryptoSha256Hex,
    createToken: () => {
      tokenCounter += 1;
      return `challenge-token-${tokenCounter}`;
    },
    hmacSha1: webCryptoHmacSha1,
    randomBytes: webCryptoRandomBytes,
    createId: () => crypto.randomUUID(),
    cipher: await createWebCryptoAes256GcmCipher(testTotpEncryptionKeyBase64),
    qrCodeRenderer: (text: string) => `<svg data-text="${text}"></svg>`,
    issuer: 'AI Writer Delivery',
    verifyPassword: verifyTestPassword,
  };
};

export const seedActiveTotpCredential = async (
  deps: Awaited<ReturnType<typeof createTwoFactorTestDependencies>>,
  input: {
    userId: string;
    secret: Uint8Array;
    lastAcceptedStep: number | null;
  },
) => {
  const encrypted = await deps.cipher.encrypt(input.secret);
  deps.store.credentials.set(input.userId, {
    userId: input.userId,
    encryptedSecret: encrypted.ciphertext,
    nonce: encrypted.nonce,
    status: 'active',
    lastAcceptedStep: input.lastAcceptedStep,
    createdAt: '2026-12-01T00:00:00.000Z',
    activatedAt: '2026-12-01T00:00:00.000Z',
  });
};

export const seedRecoveryCodes = async (
  deps: Awaited<ReturnType<typeof createTwoFactorTestDependencies>>,
  userId: string,
  plaintexts: string[],
) => {
  for (const [index, plaintext] of plaintexts.entries())
    deps.store.recoveryCodes.push({
      id: `${userId}-recovery-${index}`,
      userId,
      codeHash: await webCryptoSha256Hex(normalizeRecoveryCode(plaintext)),
      createdAt: '2026-12-01T00:00:00.000Z',
      usedAt: null,
    });
};

export const seedMembership = (
  store: InMemoryTwoFactorStore,
  input: {
    userId: string;
    tenantId: string;
    tenantSlug: string;
    requireTotp: boolean;
  },
) => {
  store.memberships.push({
    userId: input.userId,
    tenantId: input.tenantId,
    active: true,
  });
  store.tenants.set(input.tenantId, {
    id: input.tenantId,
    name: input.tenantSlug,
    slug: input.tenantSlug,
    status: 'active',
    requireTotp: input.requireTotp,
  });
};
