export const COLLECTIONS = {
  users: 'users',
  orchards: 'orchards',
  blocks: 'blocks',
  inventory: 'inventory',
  stockMovements: 'stock_movements',
  doseRules: 'dose_rules',
  detections: 'detections',
  workSchedules: 'work_schedules',
  approvals: 'approvals',
  workRealizations: 'work_realizations',
  reports: 'reports',
  aiConversations: 'ai_conversations',
  aiMessages: 'ai_messages',
  auditLogs: 'audit_logs',
  /** Pengganti UNIQUE constraint PostgreSQL. */
  uniqueKeys: 'unique_keys',
} as const;
