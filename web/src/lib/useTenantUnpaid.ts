import { useEffect, useState } from 'react';
import { subscribeTenantUnpaid } from './api';

export function useUnpaidTenantSlug(): string | null {
  const [unpaidTenantSlug, setUnpaidTenantSlug] = useState<string | null>(null);
  useEffect(
    () =>
      subscribeTenantUnpaid((tenantSlug) => setUnpaidTenantSlug(tenantSlug)),
    [],
  );
  return unpaidTenantSlug;
}
