import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useSelfSignupSettings } from '../legal-document/useSelfSignupSettings';

export function SelfSignupGate({
  children,
}: {
  children: ReactNode;
}): JSX.Element | null {
  const state = useSelfSignupSettings();
  if (state.kind === 'loading') return null;
  if (state.kind === 'loaded' && !state.selfSignupEnabled)
    return <Navigate to="/login" replace />;
  return <>{children}</>;
}
