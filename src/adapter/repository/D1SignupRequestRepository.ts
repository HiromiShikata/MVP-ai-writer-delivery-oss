import type { D1Database } from '@cloudflare/workers-types';
import type {
  SignupRequest,
  SignupRequestStatus,
} from '../../domain/entity/SignupRequest';
import type {
  SaveSignupVerificationResult,
  SignupRequestRepository,
  SignupRequestAdmissionResult,
  SignupRequestAdmissionWindows,
  SignupVerificationRecords,
} from '../../domain/usecase/adapter-interface/repository/SignupRequestRepository';

type SignupRequestRow = {
  token_hash: string;
  email: string;
  owner_name: string;
  tenant_name: string;
  password_hash: string;
  terms_of_service_version: number;
  privacy_policy_version: number;
  specified_commercial_transactions_version: number;
  consented_at: string;
  expires_at: string;
  status: SignupRequestStatus;
  verified_at: string | null;
  requested_at: string;
  client_ip: string;
};

const toSignupRequest = (row: SignupRequestRow): SignupRequest => ({
  tokenHash: row.token_hash,
  email: row.email,
  ownerName: row.owner_name,
  tenantName: row.tenant_name,
  passwordHash: row.password_hash,
  consent: {
    termsOfServiceVersion: row.terms_of_service_version,
    privacyPolicyVersion: row.privacy_policy_version,
    specifiedCommercialTransactionsVersion:
      row.specified_commercial_transactions_version,
  },
  requestedAt: row.requested_at,
  clientIp: row.client_ip,
  consentedAt: row.consented_at,
  expiresAt: row.expires_at,
  status: row.status,
  verifiedAt: row.verified_at,
});

export class D1SignupRequestRepository implements SignupRequestRepository {
  public constructor(private readonly database: D1Database) {}

  public async saveSignupRequest(request: SignupRequest): Promise<void> {
    await this.database
      .prepare(
        'INSERT INTO signup_requests (token_hash,email,owner_name,tenant_name,password_hash,terms_of_service_version,privacy_policy_version,specified_commercial_transactions_version,requested_at,consented_at,expires_at,status,verified_at,client_ip) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        request.tokenHash,
        request.email,
        request.ownerName,
        request.tenantName,
        request.passwordHash,
        request.consent.termsOfServiceVersion,
        request.consent.privacyPolicyVersion,
        request.consent.specifiedCommercialTransactionsVersion,
        request.requestedAt,
        request.consentedAt,
        request.expiresAt,
        request.status,
        request.verifiedAt,
        request.clientIp,
      )
      .run();
  }

  public async admitSignupRequest(
    request: SignupRequest,
    windows: SignupRequestAdmissionWindows,
  ): Promise<SignupRequestAdmissionResult> {
    const result = await this.database
      .prepare(
        `INSERT INTO signup_requests (token_hash,email,owner_name,tenant_name,password_hash,terms_of_service_version,privacy_policy_version,specified_commercial_transactions_version,requested_at,consented_at,expires_at,status,verified_at,client_ip)
         SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?
         WHERE NOT EXISTS (SELECT 1 FROM signup_requests WHERE email=? AND requested_at>?)
           AND (SELECT COUNT(*) FROM signup_requests WHERE email=? AND requested_at>?) < 5
           AND (SELECT COUNT(*) FROM signup_requests WHERE client_ip=? AND requested_at>?) < 10`,
      )
      .bind(
        request.tokenHash,
        request.email,
        request.ownerName,
        request.tenantName,
        request.passwordHash,
        request.consent.termsOfServiceVersion,
        request.consent.privacyPolicyVersion,
        request.consent.specifiedCommercialTransactionsVersion,
        request.requestedAt,
        request.consentedAt,
        request.expiresAt,
        request.status,
        request.verifiedAt,
        request.clientIp,
        request.email,
        windows.repeatRequestedAfter,
        request.email,
        windows.dailyRequestedAfter,
        request.clientIp,
        windows.clientRequestedAfter,
      )
      .run();
    if (result.meta.changes > 0) return 'admitted';

    const repeatCount = await this.countSignupRequestsByEmailRequestedAfter(
      request.email,
      windows.repeatRequestedAfter,
    );
    if (repeatCount > 0) return 'repeat_interval';
    const dailyCount = await this.countSignupRequestsByEmailRequestedAfter(
      request.email,
      windows.dailyRequestedAfter,
    );
    if (dailyCount >= 5) return 'daily_limit';
    const clientCount = await this.countSignupRequestsByClientIpRequestedAfter(
      request.clientIp,
      windows.clientRequestedAfter,
    );
    if (clientCount >= 10) return 'client_limit';
    throw new Error('Signup request admission was rejected without a limit');
  }

  public async removeSignupRequest(tokenHash: string): Promise<void> {
    await this.database
      .prepare('DELETE FROM signup_requests WHERE token_hash=?')
      .bind(tokenHash)
      .run();
  }

  public async deleteExpiredSignupRequests(
    requestedBefore: string,
    expiresBefore: string,
  ): Promise<void> {
    await this.database
      .prepare(
        'DELETE FROM signup_requests WHERE requested_at<? AND expires_at<?',
      )
      .bind(requestedBefore, expiresBefore)
      .run();
  }

  public async findPendingSignupRequestByTokenHash(
    tokenHash: string,
  ): Promise<SignupRequest | null> {
    const row = await this.database
      .prepare(
        "SELECT * FROM signup_requests WHERE token_hash=? AND status='pending'",
      )
      .bind(tokenHash)
      .first<SignupRequestRow>();
    return row === null ? null : toSignupRequest(row);
  }

  public async countSignupRequestsByEmailRequestedAfter(
    email: string,
    requestedAfter: string,
  ): Promise<number> {
    const row = await this.database
      .prepare(
        'SELECT COUNT(*) AS count FROM signup_requests WHERE email=? AND requested_at>?',
      )
      .bind(email, requestedAfter)
      .first<{ count: number }>();
    return row?.count ?? 0;
  }

  public async findEarliestSignupRequestRequestedAfter(
    email: string,
    requestedAfter: string,
  ): Promise<string | null> {
    const row = await this.database
      .prepare(
        'SELECT requested_at FROM signup_requests WHERE email=? AND requested_at>? ORDER BY requested_at ASC LIMIT 1',
      )
      .bind(email, requestedAfter)
      .first<{ requested_at: string }>();
    return row?.requested_at ?? null;
  }

  public async countSignupRequestsByClientIpRequestedAfter(
    clientIp: string,
    requestedAfter: string,
  ): Promise<number> {
    const row = await this.database
      .prepare(
        'SELECT COUNT(*) AS count FROM signup_requests WHERE client_ip=? AND requested_at>?',
      )
      .bind(clientIp, requestedAfter)
      .first<{ count: number }>();
    return row?.count ?? 0;
  }

  public async isEmailRegistered(email: string): Promise<boolean> {
    const row = await this.database
      .prepare('SELECT id FROM users WHERE email=?')
      .bind(email)
      .first<{ id: string }>();
    return row !== null;
  }

  public async saveSignupVerification(
    records: SignupVerificationRecords,
  ): Promise<SaveSignupVerificationResult> {
    const { tenant, ownerRole, user, userRole, session } = records;
    const statements = [
      this.database
        .prepare(
          "UPDATE signup_requests SET status='verified', verified_at=? WHERE token_hash=?",
        )
        .bind(records.verifiedAt, records.tokenHash),
      this.database
        .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
        .bind(tenant.id, tenant.name, tenant.slug, tenant.status),
      this.database
        .prepare(
          'INSERT INTO roles (id,tenant_id,name,permissions,fixed) VALUES (?,?,?,?,1)',
        )
        .bind(
          ownerRole.id,
          ownerRole.tenantId,
          ownerRole.name,
          JSON.stringify(ownerRole.permissions),
        ),
      this.database
        .prepare(
          'INSERT INTO users (id,email,name,password_hash,status) VALUES (?,?,?,?,?)',
        )
        .bind(user.id, user.email, user.name, user.passwordHash, user.status),
      this.database
        .prepare(
          'INSERT INTO user_roles (user_id,role_id,status) VALUES (?,?,?)',
        )
        .bind(userRole.userId, userRole.roleId, 'active'),
      ...records.legalConsents.map((consent) =>
        this.database
          .prepare(
            'INSERT INTO UserLegalDocument (id,user_id,legal_document_id,consented_at) VALUES (?,?,?,?)',
          )
          .bind(
            consent.id,
            consent.userId,
            consent.legalDocumentId,
            consent.consentedAt,
          ),
      ),
      this.database
        .prepare(
          'INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)',
        )
        .bind(session.token, session.userId, session.expiresAt),
    ];
    try {
      await this.database.batch(statements);
    } catch (error) {
      const row = await this.database
        .prepare('SELECT status FROM signup_requests WHERE token_hash=?')
        .bind(records.tokenHash)
        .first<{ status: SignupRequestStatus }>();
      if (row?.status === 'verified') return 'already_verified';
      throw error;
    }
    return 'saved';
  }
}
