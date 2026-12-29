import type { D1Database } from '@cloudflare/workers-types';
import type { TenantRepository } from '../../domain/usecase/adapter-interface/repository/TenantRepository';
import type { Tenant, TenantStatus } from '../../domain/entity/Tenant';
import type { TenantMemberTotpStatus } from '../../domain/entity/TenantMemberTotpStatus';

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  require_totp: number;
};

export class D1TenantRepository implements TenantRepository {
  public constructor(private readonly database: D1Database) {}

  public async findBySlug(slug: string): Promise<Tenant | null> {
    const row = await this.database
      .prepare('SELECT * FROM tenants WHERE slug=?')
      .bind(slug)
      .first<TenantRow>();
    return row
      ? {
          id: row.id,
          name: row.name,
          slug: row.slug,
          status: row.status,
          requireTotp: row.require_totp === 1,
        }
      : null;
  }

  public async updateStatus(id: string, status: TenantStatus): Promise<void> {
    await this.database
      .prepare('UPDATE tenants SET status=? WHERE id=?')
      .bind(status, id)
      .run();
  }

  public async updateRequireTotp(
    tenantId: string,
    requireTotp: boolean,
  ): Promise<void> {
    await this.database
      .prepare('UPDATE tenants SET require_totp=? WHERE id=?')
      .bind(requireTotp ? 1 : 0, tenantId)
      .run();
  }

  public async findActiveTenantIdsByUserId(userId: string): Promise<string[]> {
    const rows = await this.database
      .prepare(
        "SELECT DISTINCT r.tenant_id AS tenant_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=? AND ur.status='active' AND r.tenant_id IS NOT NULL",
      )
      .bind(userId)
      .all<{ tenant_id: string }>();
    return rows.results.map((row) => row.tenant_id);
  }

  public async findTotpRequiredSlugsByUserId(
    userId: string,
  ): Promise<string[]> {
    const rows = await this.database
      .prepare(
        "SELECT DISTINCT t.slug AS slug FROM tenants t JOIN roles r ON r.tenant_id=t.id JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=? AND ur.status='active' AND t.require_totp=1",
      )
      .bind(userId)
      .all<{ slug: string }>();
    return rows.results.map((row) => row.slug);
  }

  public async hasActiveMembership(
    userId: string,
    tenantId: string,
  ): Promise<boolean> {
    const row = await this.database
      .prepare(
        "SELECT 1 AS found FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.tenant_id=? AND ur.status='active' LIMIT 1",
      )
      .bind(userId, tenantId)
      .first<{ found: number }>();
    return row !== null;
  }

  public async findMemberTotpStatuses(
    tenantId: string,
  ): Promise<TenantMemberTotpStatus[]> {
    const rows = await this.database
      .prepare(
        "SELECT u.id AS id, u.name AS name, u.email AS email, EXISTS (SELECT 1 FROM user_totp_credentials c WHERE c.user_id=u.id AND c.status='active') AS authenticator_active FROM users u WHERE u.id IN (SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.tenant_id=? AND ur.status='active') ORDER BY u.name, u.id",
      )
      .bind(tenantId)
      .all<{
        id: string;
        name: string;
        email: string;
        authenticator_active: number;
      }>();
    return rows.results.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      authenticatorActive: row.authenticator_active === 1,
    }));
  }
}
