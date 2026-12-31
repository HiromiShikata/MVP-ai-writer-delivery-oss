import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api';
export function useResource<T>(path: string): {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: (options?: { silent?: boolean }) => void;
} {
  const [state, setState] = useState<{
    data: T | null;
    loading: boolean;
    error: string | null;
  }>({ data: null, loading: true, error: null });
  const [request, setRequest] = useState({ version: 0, silent: false });
  const reload = useCallback((options?: { silent?: boolean }) => {
    setRequest((current) => ({
      version: current.version + 1,
      silent: options?.silent ?? false,
    }));
  }, []);
  useEffect(() => {
    let active = true;
    setState((current) => ({
      ...current,
      data: request.silent ? current.data : null,
      loading: !request.silent,
      error: null,
    }));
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
  }, [path, request]);
  return { ...state, reload };
}
