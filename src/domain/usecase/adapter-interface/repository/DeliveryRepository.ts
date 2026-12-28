import type { Delivery } from '../../../entity/Delivery';

export type DeliveryRepository = {
  findById(id: string): Promise<Delivery | null>;
  claimDue(id: string, now: string, leaseUntil: string): Promise<boolean>;
};
