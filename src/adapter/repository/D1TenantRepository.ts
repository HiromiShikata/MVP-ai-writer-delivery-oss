import type { D1Database } from '@cloudflare/workers-types';
import type { TenantRepository } from '../../domain/usecase/adapter-interface/repository/TenantRepository';
import type { Tenant, TenantStatus } from '../../domain/entity/Tenant';

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
};

export class D1TenantRepository implements TenantRepository {
  public constructor(private readonly database: D1Database) {}

  public async findBySlug(slug: string): Promise<Tenant | null> {
    const row = await this.database
      .prepare('SELECT * FROM tenants WHERE slug=?')
      .bind(slug)
      .first<TenantRow>();
    return row;
  }

  public async updateStatus(id: string, status: TenantStatus): Promise<void> {
    await this.database
      .prepare('UPDATE tenants SET status=? WHERE id=?')
      .bind(status, id)
      .run();
  }
}
