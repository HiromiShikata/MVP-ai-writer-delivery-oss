import type { D1Database } from '@cloudflare/workers-types';
import type { Clock } from './domain/usecase/adapter-interface/Clock';
import type { OperatorErrorReport } from './domain/usecase/notifyOperatorError';

export async function recordOperatorErrorReport(
  database: D1Database,
  clock: Clock,
  report: Pick<OperatorErrorReport, 'source' | 'summary' | 'detail'>,
): Promise<void> {
  await database
    .prepare(
      'INSERT INTO operator_error_reports (id,source,summary,detail,occurred_at) VALUES (?,?,?,?,?)',
    )
    .bind(
      crypto.randomUUID(),
      report.source,
      report.summary,
      report.detail,
      clock.now().toISOString(),
    )
    .run();
}
