import { sql, type SQL } from 'drizzle-orm'
import type { AuditLog, NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import type { PlatformDatabase } from './platform-database'

interface AuditRow {
  id: string | number | bigint
  organization_id: string | null
  actor_kind: 'user' | 'system'
  actor_user_id: string | null
  actor_source: string | null
  action: AuditAction
  target_type: string
  target_id: string
  request_id: string
  before_revision_id: string | null
  after_revision_id: string | null
  reason: string | null
  details: AuditEvent['details']
  occurred_at: Date | string
}

function toAuditEvent(row: AuditRow): AuditEvent {
  return {
    id: Number(row.id),
    organizationId: row.organization_id,
    actor:
      row.actor_kind === 'user'
        ? { kind: 'user', userId: row.actor_user_id! }
        : { kind: 'system', source: row.actor_source! },
    action: row.action,
    target: { type: row.target_type, id: row.target_id },
    requestId: row.request_id,
    beforeRevisionId: row.before_revision_id,
    afterRevisionId: row.after_revision_id,
    reason: row.reason,
    details: row.details,
    occurredAt: new Date(row.occurred_at),
  }
}

export interface AuditListQuery {
  readonly limit: number
  readonly from?: Date
  readonly to?: Date
  readonly actions?: readonly AuditAction[]
  readonly actorUserId?: string
  readonly cursor?: { readonly id: number; readonly occurredAt: Date }
}

export class DrizzleAuditLog implements AuditLog {
  constructor(private readonly database: PlatformDatabase) {}

  async append(event: NewAuditEvent): Promise<void> {
    const actorUserId = event.actor.kind === 'user' ? event.actor.userId : null
    const actorSource = event.actor.kind === 'system' ? event.actor.source : null
    await this.database.execute(sql`
      insert into audit_events
        (organization_id, actor_kind, actor_user_id, actor_source, action, target_type, target_id,
         request_id, before_revision_id, after_revision_id, reason, details, occurred_at)
      values (${event.organizationId}, ${event.actor.kind}, ${actorUserId}, ${actorSource},
              ${event.action}, ${event.target.type}, ${event.target.id}, ${event.requestId},
              ${event.beforeRevisionId}, ${event.afterRevisionId}, ${event.reason},
              ${JSON.stringify(event.details)}::jsonb, ${event.occurredAt})
    `)
  }

  async list(organizationId: string, query: AuditListQuery): Promise<readonly AuditEvent[]> {
    const conditions: SQL[] = [sql`organization_id = ${organizationId}`]
    if (query.from !== undefined) conditions.push(sql`occurred_at >= ${query.from}`)
    if (query.to !== undefined) conditions.push(sql`occurred_at <= ${query.to}`)
    if (query.actions !== undefined && query.actions.length > 0) {
      conditions.push(
        sql`action in (${sql.join(
          query.actions.map((action) => sql`${action}`),
          sql`, `,
        )})`,
      )
    }
    if (query.actorUserId !== undefined) conditions.push(sql`actor_user_id = ${query.actorUserId}`)
    if (query.cursor !== undefined) {
      conditions.push(sql`(occurred_at, id) < (${query.cursor.occurredAt}, ${query.cursor.id})`)
    }
    const result = await this.database.execute(sql`
      select id, organization_id, actor_kind, actor_user_id, actor_source, action, target_type,
             target_id, request_id, before_revision_id, after_revision_id, reason, details, occurred_at
        from audit_events where ${sql.join(conditions, sql` and `)}
       order by occurred_at desc, id desc limit ${query.limit}
    `)
    return (result.rows as unknown as AuditRow[]).map(toAuditEvent)
  }
}
