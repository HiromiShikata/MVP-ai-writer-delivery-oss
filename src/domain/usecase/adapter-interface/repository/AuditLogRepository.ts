export type AuditLogEntry = {
  tenantId: string;
  userId: string | null;
  action: string;
  targetType: 'user' | 'tenant';
  targetId: string;
  createdAt: string;
};

export type AuditLogRepository = {
  record(entry: AuditLogEntry): Promise<void>;
};
