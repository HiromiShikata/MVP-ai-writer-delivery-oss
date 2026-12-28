export type ArticleStatus =
  | 'writing'
  | 'reviewing'
  | 'awaitingApproval'
  | 'approved'
  | 'scheduled'
  | 'onHold'
  | 'delivered';

export type Article = {
  id: string;
  seriesId: string;
  writerId: string;
  sequence: number;
  aim: string;
  status: ArticleStatus;
};
