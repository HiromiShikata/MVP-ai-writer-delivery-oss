import type { D1Database } from '@cloudflare/workers-types';
import type {
  TotpLoginChallenge,
  TotpLoginChallengePurpose,
} from '../../domain/entity/TotpLoginChallenge';
import type { TotpLoginChallengeRepository } from '../../domain/usecase/adapter-interface/repository/TotpLoginChallengeRepository';

type ChallengeRow = {
  token_hash: string;
  user_id: string;
  purpose: TotpLoginChallengePurpose;
  expires_at: string;
};

export class D1TotpLoginChallengeRepository implements TotpLoginChallengeRepository {
  public constructor(private readonly database: D1Database) {}

  public async save(challenge: TotpLoginChallenge): Promise<void> {
    await this.database
      .prepare(
        'INSERT INTO totp_login_challenges (token_hash,user_id,purpose,expires_at) VALUES (?,?,?,?)',
      )
      .bind(
        challenge.tokenHash,
        challenge.userId,
        challenge.purpose,
        challenge.expiresAt,
      )
      .run();
  }

  public async findByTokenHash(
    tokenHash: string,
  ): Promise<TotpLoginChallenge | null> {
    const row = await this.database
      .prepare('SELECT * FROM totp_login_challenges WHERE token_hash=?')
      .bind(tokenHash)
      .first<ChallengeRow>();
    return row
      ? {
          tokenHash: row.token_hash,
          userId: row.user_id,
          purpose: row.purpose,
          expiresAt: row.expires_at,
        }
      : null;
  }

  public async deleteByTokenHash(tokenHash: string): Promise<void> {
    await this.database
      .prepare('DELETE FROM totp_login_challenges WHERE token_hash=?')
      .bind(tokenHash)
      .run();
  }

  public async deleteByUserId(userId: string): Promise<void> {
    await this.database
      .prepare('DELETE FROM totp_login_challenges WHERE user_id=?')
      .bind(userId)
      .run();
  }
}
