export type DeliveryStatus =
  'scheduled' | 'onHold' | 'sending' | 'sent' | 'failed' | 'canceled';

export type Delivery = {
  id: string;
  articleId: string;
  deliveryChannelId: string;
  scheduledAt: string;
  status: DeliveryStatus;
  sentArticleRevisionId: string | null;
  sentCount: number;
  openCount: number;
  clickCount: number;
  applicationCount: number;
};
