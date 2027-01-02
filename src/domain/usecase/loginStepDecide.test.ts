import { describe, expect, it } from 'vitest';
import { loginStepDecide } from './loginStepDecide';

describe('loginStepDecide', () => {
  it.each([
    {
      label:
        'user without a second factor and no requirement keeps password-only login',
      input: { hasActiveCredential: false, requiredByTenant: false },
      expected: 'session',
    },
    {
      label: 'user with an active second factor must complete the code',
      input: { hasActiveCredential: true, requiredByTenant: false },
      expected: 'totp',
    },
    {
      label:
        'user with an active second factor and a requirement still completes the code',
      input: { hasActiveCredential: true, requiredByTenant: true },
      expected: 'totp',
    },
    {
      label:
        'required by a tenant but not enrolled must enroll before a session',
      input: { hasActiveCredential: false, requiredByTenant: true },
      expected: 'enrollment',
    },
  ])('$label', ({ input, expected }) => {
    expect(loginStepDecide(input)).toBe(expected);
  });
});
