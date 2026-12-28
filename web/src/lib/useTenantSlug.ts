import { useLocation } from 'react-router-dom';

export function useTenantSlug(): string {
  const { pathname } = useLocation();
  return pathname.split('/').filter(Boolean)[0] ?? '';
}
