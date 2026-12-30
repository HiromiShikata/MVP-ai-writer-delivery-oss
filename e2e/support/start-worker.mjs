// Starts the local Worker for the e2e suite (Playwright webServer command).
// Each start uses a fresh D1 state in a temp directory, the fictional fixture, a web build,
// and the web operation flags taken from E2E_WEB_OPERATION_FLAGS (no repository file is edited).
import console from 'node:console';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const bin = (name) => join(root, 'node_modules', '.bin', name);
const port = process.env.E2E_PORT ?? '8931';
const flags = process.env.E2E_WEB_OPERATION_FLAGS;

// off: no overrides, so the wrangler.toml values (both false) apply.
// on: both flags overridden for this worker process only.
const flagVars = {
  off: [],
  on: [
    '--var',
    'WEB_OPERATION_MENUS_ENABLED:true',
    '--var',
    'CSV_BULK_IMPORT_ENABLED:true',
  ],
};
if (!Object.hasOwn(flagVars, flags)) {
  console.error('E2E_WEB_OPERATION_FLAGS must be "on" or "off"');
  process.exit(2);
}

// Fictional accounts only; these values are used for the local D1 bootstrap.
const bootstrapEnv = {
  SUPER_ADMIN_EMAIL: 'admin@example.com',
  SUPER_ADMIN_NAME: 'Sample Admin',
  SUPER_ADMIN_PASSWORD: 'FixtureAdminPassword2026!',
  OWNER_EMAIL: 'owner@example.com',
  OWNER_NAME: 'Sample User A',
  OWNER_PASSWORD: 'FixtureOwnerPassword2026!',
  TENANT_NAME: 'Example Corp',
  TENANT_SLUG: 'example-corp',
};

const state = mkdtempSync(join(tmpdir(), 'pr3-e2e-state-'));
const fixture = join(root, 'e2e', 'fixtures', 'seed-fixture.sql');
const bootstrapSql = join(state, 'bootstrap.sql');
let worker = null;

const cleanup = () => {
  if (worker !== null && worker.exitCode === null) worker.kill('SIGTERM');
  rmSync(state, { recursive: true, force: true });
};
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

const run = (command, args, env = process.env) => {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
  }
};
const d1 = (...args) => [
  'd1',
  'execute',
  'DB',
  '--local',
  '--persist-to',
  state,
  ...args,
];

try {
  run('npm', ['run', 'build']);
  run(bin('wrangler'), [
    'd1',
    'migrations',
    'apply',
    'DB',
    '--local',
    '--persist-to',
    state,
  ]);
  run(bin('tsx'), ['scripts/createInitialAccounts.ts', bootstrapSql], {
    ...process.env,
    ...bootstrapEnv,
  });
  run(bin('wrangler'), d1('--file', bootstrapSql));
  run(bin('wrangler'), d1('--file', fixture));
  worker = spawn(
    bin('wrangler'),
    [
      'dev',
      '--local',
      '--persist-to',
      state,
      '--port',
      port,
      '--ip',
      '127.0.0.1',
      '--var',
      'ATTEMPT_LIMITS_DISABLED:true',
      ...flagVars[flags],
    ],
    { cwd: root, stdio: 'inherit' },
  );
  worker.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 1);
  });
} catch (error) {
  cleanup();
  console.error(error);
  process.exit(1);
}
