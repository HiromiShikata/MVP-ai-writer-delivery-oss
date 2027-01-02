import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

type PublicSettingsState =
  | { kind: 'loading' }
  | {
      kind: 'loaded';
      selfSignupEnabled: boolean;
      accountSecurityEnabled: boolean;
    }
  | { kind: 'failed' };

export function usePublicSettings(): PublicSettingsState {
  const [state, setState] = useState<PublicSettingsState>({
    kind: 'loading',
  });

  useEffect(() => {
    setState({ kind: 'loading' });
    void apiRequest<{
      selfSignupEnabled: boolean;
      accountSecurityEnabled?: boolean;
    }>('/api/public-settings')
      .then(({ selfSignupEnabled, accountSecurityEnabled }) =>
        setState({
          kind: 'loaded',
          selfSignupEnabled,
          accountSecurityEnabled: accountSecurityEnabled ?? false,
        }),
      )
      .catch(() => setState({ kind: 'failed' }));
  }, []);

  return state;
}
