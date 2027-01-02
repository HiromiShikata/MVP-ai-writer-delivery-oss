import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import type { UserRecoveryCode } from '../../domain/entity/UserRecoveryCode';
import type { UserTotpAttemptGuard } from '../../domain/entity/UserTotpAttemptGuard';
import type {
  UserTotpCredential,
  UserTotpCredentialStatus,
} from '../../domain/entity/UserTotpCredential';
import type { UserTotpCredentialRepository } from '../../domain/usecase/adapter-interface/repository/UserTotpCredentialRepository';

type CredentialRow = {
  user_id: string;
  encrypted_secret: string;
  nonce: string;
  status: UserTotpCredentialStatus;
  last_accepted_step: number | null;
  created_at: string;
  activated_at: string | null;
};

type AttemptGuardRow = {
  user_id: string;
  failed_attempt_count: number;
  locked_until: string | null;
  updated_at: string;
};

const toCredential = (row: CredentialRow): UserTotpCredential => ({
  userId: row.user_id,
  encryptedSecret: row.encrypted_secret,
  nonce: row.nonce,
  status: row.status,
  lastAcceptedStep: row.last_accepted_step,
  createdAt: row.created_at,
  activatedAt: row.activated_at,
});

const toAttemptGuard = (row: AttemptGuardRow): UserTotpAttemptGuard => ({
  userId: row.user_id,
  failedAttemptCount: row.failed_attempt_count,
  lockedUntil: row.locked_until,
  updatedAt: row.updated_at,
});

export class D1UserTotpCredentialRepository implements UserTotpCredentialRepository {
  public constructor(private readonly database: D1Database) {}

  public async findByUserId(
    userId: string,
  ): Promise<UserTotpCredential | null> {
    const row = await this.database
      .prepare('SELECT * FROM user_totp_credentials WHERE user_id=?')
      .bind(userId)
      .first<CredentialRow>();
    return row ? toCredential(row) : null;
  }

  public async savePending(credential: UserTotpCredential): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO user_totp_credentials (user_id,encrypted_secret,nonce,status,last_accepted_step,created_at,activated_at) VALUES (?,?,?,'pending',NULL,?,NULL) ON CONFLICT(user_id) DO UPDATE SET encrypted_secret=excluded.encrypted_secret, nonce=excluded.nonce, created_at=excluded.created_at WHERE user_totp_credentials.status='pending'",
      )
      .bind(
        credential.userId,
        credential.encryptedSecret,
        credential.nonce,
        credential.createdAt,
      )
      .run();
  }

  public async activate(input: {
    userId: string;
    activatedAt: string;
    lastAcceptedStep: number;
    recoveryCodes: UserRecoveryCode[];
  }): Promise<boolean> {
    const [activation] = await this.database.batch([
      this.database
        .prepare(
          "UPDATE user_totp_credentials SET status='active', activated_at=?, last_accepted_step=? WHERE user_id=? AND status='pending'",
        )
        .bind(input.activatedAt, input.lastAcceptedStep, input.userId),
      this.database
        .prepare(
          "DELETE FROM user_recovery_codes WHERE user_id=? AND EXISTS (SELECT 1 FROM user_totp_credentials WHERE user_id=? AND status='active' AND activated_at=?)",
        )
        .bind(input.userId, input.userId, input.activatedAt),
      ...input.recoveryCodes.map((code) =>
        this.database
          .prepare(
            "INSERT INTO user_recovery_codes (id,user_id,code_hash,created_at,used_at) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM user_totp_credentials WHERE user_id=? AND status='active' AND activated_at=?)",
          )
          .bind(
            code.id,
            code.userId,
            code.codeHash,
            code.createdAt,
            code.usedAt,
            input.userId,
            input.activatedAt,
          ),
      ),
    ]);
    return activation.meta.changes === 1;
  }

  public async recordAcceptedStep(
    userId: string,
    step: number,
  ): Promise<boolean> {
    const updated = await this.database
      .prepare(
        "UPDATE user_totp_credentials SET last_accepted_step=? WHERE user_id=? AND status='active' AND (last_accepted_step IS NULL OR last_accepted_step<?)",
      )
      .bind(step, userId, step)
      .run();
    return updated.meta.changes === 1;
  }

  public async deleteByUserId(userId: string): Promise<void> {
    await this.database.batch([
      this.database
        .prepare('DELETE FROM user_recovery_codes WHERE user_id=?')
        .bind(userId),
      this.database
        .prepare('DELETE FROM user_totp_credentials WHERE user_id=?')
        .bind(userId),
    ]);
  }

  public async countUnusedRecoveryCodes(userId: string): Promise<number> {
    const row = await this.database
      .prepare(
        'SELECT COUNT(*) AS count FROM user_recovery_codes WHERE user_id=? AND used_at IS NULL',
      )
      .bind(userId)
      .first<{ count: number }>();
    return row?.count ?? 0;
  }

  public async replaceRecoveryCodes(
    userId: string,
    recoveryCodes: UserRecoveryCode[],
  ): Promise<void> {
    await this.database.batch([
      this.database
        .prepare('DELETE FROM user_recovery_codes WHERE user_id=?')
        .bind(userId),
      ...recoveryCodes.map((code) => this.insertRecoveryCode(code)),
    ]);
  }

  public async consumeRecoveryCode(
    userId: string,
    codeHash: string,
    usedAt: string,
  ): Promise<boolean> {
    const updated = await this.database
      .prepare(
        'UPDATE user_recovery_codes SET used_at=? WHERE user_id=? AND code_hash=? AND used_at IS NULL',
      )
      .bind(usedAt, userId, codeHash)
      .run();
    return updated.meta.changes === 1;
  }

  public async findAttemptGuard(
    userId: string,
  ): Promise<UserTotpAttemptGuard | null> {
    const row = await this.database
      .prepare('SELECT * FROM user_totp_attempt_guards WHERE user_id=?')
      .bind(userId)
      .first<AttemptGuardRow>();
    return row ? toAttemptGuard(row) : null;
  }

  public async recordAttemptFailure(input: {
    userId: string;
    nowIso: string;
    failureLimit: number;
    lockedUntil: string;
  }): Promise<void> {
    const firstFailureLocks = 1 >= input.failureLimit;
    // A single upsert increments the count in the database, so concurrent
    // failures each add one instead of overwriting the others' increments.
    await this.database
      .prepare(
        'INSERT INTO user_totp_attempt_guards (user_id,failed_attempt_count,locked_until,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET failed_attempt_count=CASE WHEN user_totp_attempt_guards.failed_attempt_count+1 < ? THEN user_totp_attempt_guards.failed_attempt_count+1 ELSE 0 END, locked_until=CASE WHEN user_totp_attempt_guards.failed_attempt_count+1 < ? THEN user_totp_attempt_guards.locked_until ELSE ? END, updated_at=?',
      )
      .bind(
        input.userId,
        firstFailureLocks ? 0 : 1,
        firstFailureLocks ? input.lockedUntil : null,
        input.nowIso,
        input.failureLimit,
        input.failureLimit,
        input.lockedUntil,
        input.nowIso,
      )
      .run();
  }

  public async saveAttemptGuard(guard: UserTotpAttemptGuard): Promise<void> {
    await this.database
      .prepare(
        'INSERT INTO user_totp_attempt_guards (user_id,failed_attempt_count,locked_until,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET failed_attempt_count=excluded.failed_attempt_count, locked_until=excluded.locked_until, updated_at=excluded.updated_at',
      )
      .bind(
        guard.userId,
        guard.failedAttemptCount,
        guard.lockedUntil,
        guard.updatedAt,
      )
      .run();
  }

  private insertRecoveryCode(code: UserRecoveryCode): D1PreparedStatement {
    return this.database
      .prepare(
        'INSERT INTO user_recovery_codes (id,user_id,code_hash,created_at,used_at) VALUES (?,?,?,?,?)',
      )
      .bind(code.id, code.userId, code.codeHash, code.createdAt, code.usedAt);
  }
}
