import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { SessionResponse } from '../../../src/shared/apiContract';
import { apiRequest } from './api';
type Session = SessionResponse['user'] & { csvBulkImportEnabled: boolean };
type SessionContextValue = {
  user: Session | null;
  featureFlags: SessionResponse['featureFlags'];
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};
export const SessionContext = createContext<SessionContextValue | null>(null);
export function SessionProvider({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  const [user, setUser] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [featureFlags, setFeatureFlags] = useState<
    SessionResponse['featureFlags']
  >({ webOperationMenusEnabled: false });
  const refresh = async () => {
    try {
      const data = await apiRequest<SessionResponse>('/api/session');
      setUser(data.user);
      setFeatureFlags(data.featureFlags ?? { webOperationMenusEnabled: false });
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  const logout = async () => {
    await apiRequest('/api/session', { method: 'DELETE' });
    setUser(null);
  };
  return (
    <SessionContext.Provider
      value={{ user, featureFlags, loading, refresh, logout }}
    >
      {children}
    </SessionContext.Provider>
  );
}
export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProviderが必要です');
  return value;
}

export function useOptionalSession(): SessionContextValue | null {
  return useContext(SessionContext);
}
