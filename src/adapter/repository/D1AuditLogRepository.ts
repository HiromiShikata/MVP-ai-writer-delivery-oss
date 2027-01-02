import type { D1Database } from '@cloudflare/workers-types';
import type {
  AuditLogEntry,
  AuditLogRepository,
} from '../../domain/usecase/adapter-interface/repository/AuditLogRepository';

export class D1AuditLogRepository implements AuditLogRepository {
  public constructor(private readonly database: D1Database) {}

  public async record(entry: AuditLogEntry): Promise<void> {
    await this.database
      .prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?,?)')
      .bind(
        crypto.randomUUID(),
        entry.tenantId,
        entry.userId,
        entry.action,
        entry.targetType,
        entry.targetId,
        entry.createdAt,
      )
      .run();
  }
}
