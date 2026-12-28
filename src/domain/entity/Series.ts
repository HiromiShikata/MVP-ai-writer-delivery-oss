export type SeriesPlanStatus =
  'writing' | 'awaitingApproval' | 'approved' | 'failed';

export type Series = {
  id: string;
  tenantId: string;
  writerId: string;
  title: string;
  purpose: string;
  articleCount: number;
  planStatus: SeriesPlanStatus;
  planApprovedBy: string | null;
  planApprovedAt: string | null;
};
