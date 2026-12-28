export const statusLabels = {
  active: '有効',
  suspended: '停止中',
  approved: '承認済み',
  awaitingApproval: '承認待ち',
  scheduled: '予約済み',
  sent: '配信済み',
  onHold: '保留中',
  failed: '失敗',
  canceled: 'キャンセル',
} as const;
export type StatusKey = keyof typeof statusLabels;
