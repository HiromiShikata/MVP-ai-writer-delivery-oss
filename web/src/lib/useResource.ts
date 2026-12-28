import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api';
export function useResource<T>(path: string): {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const [state, setState] = useState<{
    data: T | null;
    loading: boolean;
    error: string | null;
  }>({ data: null, loading: true, error: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setState({ data: null, loading: true, error: null });
    apiRequest<T>(path)
      .then((data) => active && setState({ data, loading: false, error: null }))
      .catch(
        (error: unknown) =>
          active &&
          setState({
            data: null,
            loading: false,
            error:
              error instanceof Error ? error.message : '読み込みに失敗しました',
          }),
      );
    return () => {
      active = false;
    };
  }, [path, version]);
  return { ...state, reload };
}
