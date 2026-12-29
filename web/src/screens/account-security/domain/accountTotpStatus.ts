export type AccountTotpStatus = {
  enrolled: boolean;
  recoveryCodeCount: number;
  requiredByTenantSlugs: string[];
};

export type AccountSecurityPanel =
  | { kind: 'none' }
  | { kind: 'enroll-password' }
  | { kind: 'enroll-code'; qrSvg: string }
  | { kind: 'regenerate' }
  | { kind: 'disable' }
  | { kind: 'recovery-codes'; recoveryCodes: string[] };
