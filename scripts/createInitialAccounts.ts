import { writeFile } from 'node:fs/promises';
import { hash } from '../src/adapter/repository/D1InitialAccountBootstrap';

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const sqlValue = (value: string): string => `'${value.replaceAll("'", "''")}'`;

const main = async (): Promise<void> => {
  const outputPath = process.argv[2];
  if (!outputPath) throw new Error('an output path is required as argv[2]');
  const superAdminEmail = required('SUPER_ADMIN_EMAIL');
  const superAdminName = required('SUPER_ADMIN_NAME');
  const superAdminPassword = required('SUPER_ADMIN_PASSWORD');
  const ownerEmail = required('OWNER_EMAIL');
  const ownerName = required('OWNER_NAME');
  const ownerPassword = required('OWNER_PASSWORD');
  const tenantName = required('TENANT_NAME');
  const tenantSlug = required('TENANT_SLUG');
  const tenantId = crypto.randomUUID();
  const superAdminId = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const superAdminRoleId = crypto.randomUUID();
  const ownerRoleId = crypto.randomUUID();
  const permissions = JSON.stringify([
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
  ]);
  const [superAdminHash, ownerHash] = await Promise.all([
    hash(superAdminPassword),
    hash(ownerPassword),
  ]);
  const statements = [
    `INSERT OR IGNORE INTO tenants (id,name,slug,status) VALUES (${sqlValue(tenantId)},${sqlValue(tenantName)},${sqlValue(tenantSlug)},'active');`,
    `INSERT OR IGNORE INTO users (id,email,name,password_hash,status) VALUES (${sqlValue(superAdminId)},${sqlValue(superAdminEmail)},${sqlValue(superAdminName)},${sqlValue(superAdminHash)},'active');`,
    `INSERT OR IGNORE INTO users (id,email,name,password_hash,status) VALUES (${sqlValue(ownerId)},${sqlValue(ownerEmail)},${sqlValue(ownerName)},${sqlValue(ownerHash)},'active');`,
    `INSERT INTO roles (id,tenant_id,name,permissions,fixed) SELECT ${sqlValue(superAdminRoleId)},NULL,'SuperAdmin',${sqlValue(permissions)},1 WHERE NOT EXISTS (SELECT 1 FROM roles WHERE tenant_id IS NULL AND fixed=1);`,
    `INSERT INTO roles (id,tenant_id,name,permissions,fixed) SELECT ${sqlValue(ownerRoleId)},(SELECT id FROM tenants WHERE slug=${sqlValue(tenantSlug)}),'Owner',${sqlValue(permissions)},1 WHERE NOT EXISTS (SELECT 1 FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=${sqlValue(tenantSlug)}) AND fixed=1);`,
    `INSERT OR IGNORE INTO user_roles (user_id,role_id,status) VALUES ((SELECT id FROM users WHERE email=${sqlValue(superAdminEmail)}),(SELECT id FROM roles WHERE tenant_id IS NULL AND fixed=1),'active');`,
    `INSERT OR IGNORE INTO user_roles (user_id,role_id,status) VALUES ((SELECT id FROM users WHERE email=${sqlValue(ownerEmail)}),(SELECT id FROM roles WHERE tenant_id=(SELECT id FROM tenants WHERE slug=${sqlValue(tenantSlug)}) AND fixed=1),'active');`,
  ];
  await writeFile(outputPath, `${statements.join('\n')}\n`, 'utf8');
};

await main();
