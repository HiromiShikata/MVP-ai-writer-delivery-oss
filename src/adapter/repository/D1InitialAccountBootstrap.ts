import type { D1Database } from '@cloudflare/workers-types';
import type { Clock } from '../../domain/usecase/adapter-interface/Clock';
export type BootstrapInput = {
  superAdmin: { email: string; name: string; password: string };
  tenant: { name: string; slug: string };
  owner: { email: string; name: string; password: string };
};
const id = () => crypto.randomUUID();
const hash = async (value: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(value),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  );
  return `${Array.from(salt).join(',')}:${Array.from(new Uint8Array(bits)).join(',')}`;
};
export const verifyPassword = async (value: string, stored: string) => {
  const [saltText, bitsText] = stored.split(':');
  const salt = new Uint8Array(saltText.split(',').map(Number));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(value),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  );
  const valid = Array.from(new Uint8Array(bits)).join(',') === bitsText;
  return valid;
};
export async function bootstrapInitialAccounts(
  database: D1Database,
  input: BootstrapInput,
  clock: Clock,
): Promise<void> {
  const existing = await database
    .prepare('SELECT id FROM users WHERE email=?')
    .bind(input.superAdmin.email)
    .first();
  if (existing) return;
  const tenantId = id();
  const superId = id();
  const ownerId = id();
  const ownerRole = id();
  const superRole = id();
  await database.batch([
    database
      .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
      .bind(tenantId, input.tenant.name, input.tenant.slug, 'active'),
    database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        superId,
        input.superAdmin.email,
        input.superAdmin.name,
        await hash(input.superAdmin.password),
        'active',
      ),
    database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        ownerId,
        input.owner.email,
        input.owner.name,
        await hash(input.owner.password),
        'active',
      ),
    database
      .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
      .bind(
        superRole,
        null,
        'SuperAdmin',
        JSON.stringify([
          'userManagement',
          'roleManagement',
          'deliveryChannelManagement',
          'writerManagement',
          'reviewerManagement',
          'sourceMaterialManagement',
          'seriesArticleView',
          'seriesArticleEdit',
          'articleApproval',
          'deliveryScheduling',
        ]),
        1,
      ),
    database
      .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
      .bind(
        ownerRole,
        tenantId,
        'Owner',
        JSON.stringify([
          'userManagement',
          'roleManagement',
          'deliveryChannelManagement',
          'writerManagement',
          'reviewerManagement',
          'sourceMaterialManagement',
          'seriesArticleView',
          'seriesArticleEdit',
          'articleApproval',
          'deliveryScheduling',
        ]),
        1,
      ),
    database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind(superId, superRole, 'active'),
    database
      .prepare('INSERT INTO user_roles VALUES (?,?,?)')
      .bind(ownerId, ownerRole, 'active'),
  ]);
  void clock;
}
export { hash };
