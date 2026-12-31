import type { DeliveryStatus } from '../entity/Delivery';

export type DeliveryCancelDecision = 'cancel' | 'alreadyCanceled' | 'refused';

export function decideDeliveryCancel(
  status: DeliveryStatus,
): DeliveryCancelDecision {
  if (status === 'scheduled' || status === 'onHold') return 'cancel';
  if (status === 'canceled') return 'alreadyCanceled';
  return 'refused';
}
