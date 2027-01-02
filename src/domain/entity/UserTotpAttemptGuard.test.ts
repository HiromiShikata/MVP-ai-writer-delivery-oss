import { describe, expect, it } from 'vitest';
import {
  totpAttemptGuardAfterFailure,
  totpAttemptGuardClearedFor,
  totpAttemptGuardLocked,
  totpFailureLimit,
  totpLockMilliseconds,
} from './UserTotpAttemptGuard';

const userId = 'user-1';
const startIso = '2026-12-24T00:00:00.000Z';

const failuresUntilLock = (count: number, atIso: string) => {
  let guard = null;
  for (let index = 0; index < count; index += 1)
    guard = totpAttemptGuardAfterFailure(guard, userId, atIso);
  return guard;
};

describe('TOTP attempt guard', () => {
  it('uses five failures and a fifteen-minute lock', () => {
    expect(totpFailureLimit).toBe(5);
    expect(totpLockMilliseconds).toBe(15 * 60 * 1000);
  });

  it.each([
    { label: 'no guard yet', guard: null, nowIso: startIso, locked: false },
    {
      label: 'four failures',
      guard: failuresUntilLock(4, startIso),
      nowIso: startIso,
      locked: false,
    },
    {
      label: 'five failures, inside the lock',
      guard: failuresUntilLock(5, startIso),
      nowIso: '2026-12-24T00:14:59.999Z',
      locked: true,
    },
    {
      label: 'five failures, lock expired',
      guard: failuresUntilLock(5, startIso),
      nowIso: '2026-12-24T00:15:00.000Z',
      locked: false,
    },
    {
      label: 'cleared after success',
      guard: totpAttemptGuardClearedFor(userId, startIso),
      nowIso: startIso,
      locked: false,
    },
  ])('$label', ({ guard, nowIso, locked }) => {
    expect(totpAttemptGuardLocked(guard, nowIso)).toBe(locked);
  });

  it('requires five fresh failures after an expired lock before locking again', () => {
    const expired = failuresUntilLock(5, startIso);
    const afterExpiry = '2026-12-24T00:20:00.000Z';
    let guard = expired;
    for (let index = 0; index < 4; index += 1)
      guard = totpAttemptGuardAfterFailure(guard, userId, afterExpiry);
    expect(totpAttemptGuardLocked(guard, afterExpiry)).toBe(false);
    guard = totpAttemptGuardAfterFailure(guard, userId, afterExpiry);
    expect(totpAttemptGuardLocked(guard, afterExpiry)).toBe(true);
  });
});
