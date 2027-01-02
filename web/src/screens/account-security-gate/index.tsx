import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { usePublicSettings } from '../legal-document/usePublicSettings';

export function AccountSecurityGate({
  children,
}: {
  children: ReactNode;
}): JSX.Element | null {
  const state = usePublicSettings();
  if (state.kind === 'loading') return null;
  if (state.kind === 'loaded' && !state.accountSecurityEnabled)
    return <Navigate to="/login" replace />;
  return <>{children}</>;
}
