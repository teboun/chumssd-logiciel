import type { AuditEntry, AuditPage, AuditQuery, SessionUser } from '../../shared/types'
import { assertCan } from '../auth/guard'
import type { CoreContext } from '../context'

export interface AuditRecord {
  userId: number | null
  action: string
  entity?: string
  entityId?: string | number
  /** Never put passwords or hashes here. */
  details?: Record<string, unknown>
}

/** Appends one line to the audit log. There is no update or delete. */
export function recordAudit(ctx: CoreContext, record: AuditRecord): void {
  ctx.db.run(
    `INSERT INTO audit_log (at, user_id, action, entity, entity_id, details)
     VALUES (@at, @userId, @action, @entity, @entityId, @details)`,
    {
      at: ctx.now().toISOString(),
      userId: record.userId,
      action: record.action,
      entity: record.entity ?? null,
      entityId: record.entityId === undefined ? null : String(record.entityId),
      details: record.details ? JSON.stringify(record.details) : null,
    },
  )
}

interface AuditRow {
  id: number
  at: string
  user_id: number | null
  username: string | null
  action: string
  entity: string | null
  entity_id: string | null
  details: string | null
}

export function listAudit(ctx: CoreContext, actor: SessionUser | null, query: AuditQuery = {}): AuditPage {
  assertCan(actor, 'audit.view')
  const limit = Math.min(Math.max(Math.trunc(query.limit ?? 50), 1), 200)
  const rows = ctx.db.all<AuditRow>(
    `SELECT a.id, a.at, a.user_id, u.username, a.action, a.entity, a.entity_id, a.details
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
      WHERE (@beforeId IS NULL OR a.id < @beforeId)
      ORDER BY a.id DESC
      LIMIT @limit`,
    { beforeId: query.beforeId ?? null, limit: limit + 1 },
  )
  const entries: AuditEntry[] = rows.slice(0, limit).map((row) => ({
    id: row.id,
    at: row.at,
    userId: row.user_id,
    username: row.username,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    details: row.details ? (JSON.parse(row.details) as Record<string, unknown>) : null,
  }))
  return { entries, hasMore: rows.length > limit }
}
