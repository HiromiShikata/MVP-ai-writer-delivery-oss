import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { usePublicSettings } from '../legal-document/usePublicSettings';

export function SelfSignupGate({
  children,
}: {
  children: ReactNode;
}): JSX.Element | null {
  const state = usePublicSettings();
  if (state.kind === 'loading') return null;
  if (state.kind === 'loaded' && !state.selfSignupEnabled)
    return <Navigate to="/login" replace />;
  return <>{children}</>;
}
