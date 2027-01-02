export type LoginStep = 'session' | 'totp' | 'enrollment';

export const loginStepDecide = (input: {
  hasActiveCredential: boolean;
  requiredByTenant: boolean;
}): LoginStep => {
  if (input.hasActiveCredential) return 'totp';
  if (input.requiredByTenant) return 'enrollment';
  return 'session';
};
