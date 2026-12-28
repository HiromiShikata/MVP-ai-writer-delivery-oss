import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

type SelfSignupSettingsState =
  | { kind: 'loading' }
  | { kind: 'loaded'; selfSignupEnabled: boolean }
  | { kind: 'failed' };

export function useSelfSignupSettings(): SelfSignupSettingsState {
  const [state, setState] = useState<SelfSignupSettingsState>({
    kind: 'loading',
  });

  useEffect(() => {
    setState({ kind: 'loading' });
    void apiRequest<{ selfSignupEnabled: boolean }>('/api/public-settings')
      .then(({ selfSignupEnabled }) =>
        setState({ kind: 'loaded', selfSignupEnabled }),
      )
      .catch(() => setState({ kind: 'failed' }));
  }, []);

  return state;
}
