import type { D1Database } from '@cloudflare/workers-types';
import type { DeliveryRepository } from '../../domain/usecase/adapter-interface/repository/DeliveryRepository';
import type { Delivery } from '../../domain/entity/Delivery';

export class D1DeliveryRepository implements DeliveryRepository {
  public constructor(private readonly database: D1Database) {}

  public async findById(id: string): Promise<Delivery | null> {
    const row = await this.database
      .prepare(
        'SELECT id,article_id,channel_id,scheduled_at,status,sent_revision_id,sent_count,open_count,click_count,application_count FROM deliveries WHERE id=?',
      )
      .bind(id)
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      id: String(row.id),
      articleId: String(row.article_id),
      deliveryChannelId: String(row.channel_id),
      scheduledAt: String(row.scheduled_at),
      status: row.status as Delivery['status'],
      sentArticleRevisionId:
        row.sent_revision_id === null ? null : String(row.sent_revision_id),
      sentCount: Number(row.sent_count),
      openCount: Number(row.open_count),
      clickCount: Number(row.click_count),
      applicationCount: Number(row.application_count),
    };
  }

  public async claimDue(
    id: string,
    now: string,
    leaseUntil: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        'UPDATE deliveries SET status="sending", next_attempt_at=? WHERE id=? AND status="scheduled" AND scheduled_at<=?',
      )
      .bind(leaseUntil, id, now)
      .run();
    return result.meta.changes === 1;
  }
}
