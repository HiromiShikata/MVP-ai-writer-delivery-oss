import type { D1Database } from '@cloudflare/workers-types';
import type { SessionRepository } from '../../domain/usecase/adapter-interface/repository/SessionRepository';

export class D1SessionRepository implements SessionRepository {
  public constructor(private readonly database: D1Database) {}

  public async deleteByUserIds(userIds: string[]): Promise<void> {
    if (userIds.length === 0) return;
    await this.database.batch(
      userIds.map((userId) =>
        this.database
          .prepare('DELETE FROM sessions WHERE user_id=?')
          .bind(userId),
      ),
    );
  }
}
