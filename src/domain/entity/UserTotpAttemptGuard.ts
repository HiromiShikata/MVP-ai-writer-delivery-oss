export type UserTotpAttemptGuard = {
  userId: string;
  failedAttemptCount: number;
  lockedUntil: string | null;
  updatedAt: string;
};

export const totpFailureLimit = 5;
export const totpLockMilliseconds = 15 * 60 * 1000;

export const totpAttemptGuardLocked = (
  guard: UserTotpAttemptGuard | null,
  nowIso: string,
): boolean =>
  guard?.lockedUntil != null &&
  Date.parse(nowIso) < Date.parse(guard.lockedUntil);

export const totpAttemptGuardAfterFailure = (
  guard: UserTotpAttemptGuard | null,
  userId: string,
  nowIso: string,
): UserTotpAttemptGuard => {
  const failedAttemptCount = (guard?.failedAttemptCount ?? 0) + 1;
  if (failedAttemptCount < totpFailureLimit)
    return {
      userId,
      failedAttemptCount,
      lockedUntil: guard?.lockedUntil ?? null,
      updatedAt: nowIso,
    };
  return {
    userId,
    failedAttemptCount: 0,
    lockedUntil: new Date(
      Date.parse(nowIso) + totpLockMilliseconds,
    ).toISOString(),
    updatedAt: nowIso,
  };
};

export const totpAttemptGuardClearedFor = (
  userId: string,
  nowIso: string,
): UserTotpAttemptGuard => ({
  userId,
  failedAttemptCount: 0,
  lockedUntil: null,
  updatedAt: nowIso,
});
