import type { SignupRequest } from '../../../entity/SignupRequest';
import type { Tenant } from '../../../entity/Tenant';
import type { User } from '../../../entity/User';
import type { UserLegalDocument } from '../../../entity/UserLegalDocument';

export type SignupVerificationRecords = {
  verifiedAt: string;
  tokenHash: string;
  tenant: Tenant;
  ownerRole: {
    id: string;
    tenantId: string;
    name: 'Owner';
    permissions: readonly string[];
  };
  user: User;
  userRole: { userId: string; roleId: string };
  legalConsents: UserLegalDocument[];
  session: { token: string; userId: string; expiresAt: string };
};

export type SaveSignupVerificationResult = 'saved' | 'already_verified';

export type SignupRequestAdmissionResult =
  'admitted' | 'repeat_interval' | 'daily_limit' | 'client_limit';

export type SignupRequestAdmissionWindows = {
  repeatRequestedAfter: string;
  dailyRequestedAfter: string;
  clientRequestedAfter: string;
};

export type SignupRequestRepository = {
  saveSignupRequest(request: SignupRequest): Promise<void>;
  admitSignupRequest: (
    request: SignupRequest,
    windows: SignupRequestAdmissionWindows,
  ) => Promise<SignupRequestAdmissionResult>;
  removeSignupRequest: (tokenHash: string) => Promise<void>;
  deleteExpiredSignupRequests(
    requestedBefore: string,
    expiresBefore: string,
  ): Promise<void>;
  findPendingSignupRequestByTokenHash(
    tokenHash: string,
  ): Promise<SignupRequest | null>;
  countSignupRequestsByEmailRequestedAfter(
    email: string,
    requestedAfter: string,
  ): Promise<number>;
  findEarliestSignupRequestRequestedAfter: (
    email: string,
    requestedAfter: string,
  ) => Promise<string | null>;
  countSignupRequestsByClientIpRequestedAfter(
    clientIp: string,
    requestedAfter: string,
  ): Promise<number>;
  isEmailRegistered(email: string): Promise<boolean>;
  saveSignupVerification(
    records: SignupVerificationRecords,
  ): Promise<SaveSignupVerificationResult>;
};
