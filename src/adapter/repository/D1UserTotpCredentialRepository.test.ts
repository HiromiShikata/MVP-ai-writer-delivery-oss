import type { D1Database } from '@cloudflare/workers-types';
import { beforeAll, describe, expect, it } from 'vitest';
import { userTotpAttemptFailureRecord } from '../../domain/usecase/userTotpAttemptRecord';
import { initializeTestingDatabase } from '../../testing/app';
import { createSqliteD1Database } from '../../testing/sqliteD1';
import { D1UserTotpCredentialRepository } from './D1UserTotpCredentialRepository';

const nowIso = '2027-01-02T00:00:00.000Z';
const userId = 'attempt-user';

describe('D1UserTotpCredentialRepository attempt guard', () => {
  let database: D1Database;

  beforeAll(async () => {
    database = createSqliteD1Database();
    await initializeTestingDatabase(database);
    await database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        userId,
        'attempt-user@example.test',
        'Attempt user',
        'unused-hash',
        'active',
      )
      .run();
  });

  it('keeps every concurrent failed attempt in the count and locks after the limit', async () => {
    const repository = new D1UserTotpCredentialRepository(database);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        userTotpAttemptFailureRecord(repository, userId, nowIso),
      ),
    );
    const guard = await repository.findAttemptGuard(userId);
    expect(guard?.lockedUntil).not.toBeNull();
    expect(guard?.failedAttemptCount).toBe(0);
  });

  it('counts a single failure without locking and keeps the count across calls', async () => {
    const repository = new D1UserTotpCredentialRepository(database);
    await database
      .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
      .bind(
        'attempt-second',
        'attempt-second@example.test',
        'Attempt second',
        'unused-hash',
        'active',
      )
      .run();
    await userTotpAttemptFailureRecord(repository, 'attempt-second', nowIso);
    await userTotpAttemptFailureRecord(repository, 'attempt-second', nowIso);
    const guard = await repository.findAttemptGuard('attempt-second');
    expect(guard?.failedAttemptCount).toBe(2);
    expect(guard?.lockedUntil).toBeNull();
  });
});
