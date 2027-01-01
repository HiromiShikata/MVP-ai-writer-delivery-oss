import { useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from '../../../../lib/api';
import type { SignupVerificationState } from '../../domain/signupVerificationState';

const verificationFailureState = (reason: unknown): SignupVerificationState => {
  if (reason instanceof ApiError && reason.code === 'email_already_registered')
    return { kind: 'email_already_registered' };
  if (
    reason instanceof ApiError &&
    reason.status === 409 &&
    reason.code === 'legal_document_version_changed'
  )
    return { kind: 'legal_document_version_changed' };
  if (reason instanceof ApiError && reason.status === 400)
    return { kind: 'invalid_token' };
  return { kind: 'failed' };
};

export function useSignupVerification(token: string): SignupVerificationState {
  const [state, setState] = useState<SignupVerificationState>({
    kind: 'verifying',
  });

  const submittedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (submittedTokenRef.current === token) return;
    submittedTokenRef.current = token;
    setState({ kind: 'verifying' });
    void apiRequest<{ tenantSlug: string }>('/api/signup-verifications', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((body) =>
        setState({ kind: 'completed', tenantSlug: body.tenantSlug }),
      )
      .catch((reason: unknown) => setState(verificationFailureState(reason)));
  }, [token]);

  return state;
}
