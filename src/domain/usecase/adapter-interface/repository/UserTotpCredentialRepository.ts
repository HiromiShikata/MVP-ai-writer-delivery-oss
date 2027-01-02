import type { UserRecoveryCode } from '../../../entity/UserRecoveryCode';
import type { UserTotpAttemptGuard } from '../../../entity/UserTotpAttemptGuard';
import type { UserTotpCredential } from '../../../entity/UserTotpCredential';

export type UserTotpCredentialRepository = {
  findByUserId(userId: string): Promise<UserTotpCredential | null>;
  savePending(credential: UserTotpCredential): Promise<void>;
  activate(input: {
    userId: string;
    activatedAt: string;
    lastAcceptedStep: number;
    recoveryCodes: UserRecoveryCode[];
  }): Promise<boolean>;
  recordAcceptedStep(userId: string, step: number): Promise<boolean>;
  deleteByUserId(userId: string): Promise<void>;
  countUnusedRecoveryCodes(userId: string): Promise<number>;
  replaceRecoveryCodes(
    userId: string,
    recoveryCodes: UserRecoveryCode[],
  ): Promise<void>;
  consumeRecoveryCode(
    userId: string,
    codeHash: string,
    usedAt: string,
  ): Promise<boolean>;
  findAttemptGuard(userId: string): Promise<UserTotpAttemptGuard | null>;
  saveAttemptGuard(guard: UserTotpAttemptGuard): Promise<void>;
  recordAttemptFailure(input: {
    userId: string;
    nowIso: string;
    failureLimit: number;
    lockedUntil: string;
  }): Promise<void>;
};
