import { apiRequest } from '../../../../lib/api';

export function cancelDelivery(
  tenantSlug: string,
  deliveryId: string,
): Promise<null> {
  return apiRequest<null>(
    `/api/tenants/${tenantSlug}/deliveries/${deliveryId}/status`,
    {
      method: 'PUT',
      body: JSON.stringify({ status: 'canceled' }),
    },
  );
}
