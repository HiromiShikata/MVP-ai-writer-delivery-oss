export type SessionRepository = {
  deleteByUserIds(userIds: string[]): Promise<void>;
};
