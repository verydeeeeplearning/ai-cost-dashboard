import { sql, type SQL } from 'drizzle-orm'
import type { ActivityRecord, ActivityReader } from '@/application/platform/ports/activity-reader'
import type { AuditListQuery } from '@/application/platform/ports/audit-log'
import type { PlatformDatabase } from './platform-database'

interface ActivityRow {
  id: string
  origin: ActivityRecord['origin']
  action: ActivityRecord['action']
  actor_kind: 'user' | 'system'
  actor_user_id: string | null
  actor_source: string | null
  target_type: string
  target_id: string
  before_revision_id: string | null
  after_revision_id: string | null
  reason: string | null
  details: ActivityRecord['details']
  request_id: string
  cursor_time: string
}

/** 조직 범위와 시각의 정밀도를 유지해 기록 3종류를 한 페이지로 합친다. */
export class DrizzleActivityReader implements ActivityReader {
  constructor(private readonly database: PlatformDatabase) {}
  async list(organizationId: string, query: AuditListQuery): Promise<readonly ActivityRecord[]> {
    const conditions: SQL[] = []
    if (query.from !== undefined) conditions.push(sql`occurred_at >= ${query.from}`)
    if (query.to !== undefined) conditions.push(sql`occurred_at <= ${query.to}`)
    if (query.actorUserId !== undefined) conditions.push(sql`actor_user_id = ${query.actorUserId}`)
    if (query.group !== undefined) conditions.push(sql`action_group = ${query.group}`)
    else if (query.actions !== undefined)
      conditions.push(
        query.actions.length === 0
          ? sql`false`
          : sql`action in (${sql.join(
              query.actions.map((action) => sql`${action}`),
              sql`, `,
            )})`,
      )
    if (query.cursor !== undefined) {
      const origin = query.cursor.origin ?? 'audit'
      const order = origin === 'audit' ? 2 : origin === 'revision' ? 1 : 0
      const id = query.cursor.resourceId ?? String(query.cursor.id)
      const sortId = origin === 'audit' ? id.padStart(20, '0') : id.toLowerCase()
      conditions.push(
        sql`(occurred_at, source_order, sort_id) < (${query.cursor.exactOccurredAt ?? query.cursor.occurredAt}::timestamptz, ${order}, ${sortId})`,
      )
    }
    const result = await this.database.execute(sql`
      with activities as (
        select id::text as id, 'audit'::text as origin, 2 as source_order, lpad(id::text, 20, '0') as sort_id,
          actor_kind, actor_user_id, actor_source, action, target_type, target_id,
          before_revision_id, after_revision_id, reason, details, request_id, occurred_at,
          case when action like 'organization.%' or action like 'invitation.%' then 'organization'
               when action like 'membership.%' then 'membership' when action like 'project.%' then 'project'
               when action like 'scenario.%' or action like 'scenarios.%' then 'scenario'
               when action like 'budget_baseline.%' then 'budget' when action like 'public_link.%' then 'sharing'
               else 'system' end as action_group
          from audit_events where organization_id = ${organizationId}
        union all
        select id::text, 'revision', 1, id::text, 'user', created_by, null, 'scenario.revision_saved',
          'scenario', scenario_id::text, parent_revision_id, id, null,
          jsonb_build_object('number', number, 'source', source), request_id, created_at, 'scenario'
          from scenario_revisions where organization_id = ${organizationId}
        union all
        select c.id::text, 'calculation', 0, c.id::text, 'user', c.requested_by, null,
          case when c.status = 'completed' then 'calculation.completed' else 'calculation.failed' end,
          'scenario', r.scenario_id::text, null, c.revision_id, null,
          jsonb_build_object('runId', c.id, 'calculationKey', c.calculation_key, 'failureCode', c.failure_code),
          c.request_id, c.created_at, 'calculation'
          from calculation_runs c join scenario_revisions r on r.id = c.revision_id and r.organization_id = c.organization_id
         where c.organization_id = ${organizationId} and c.status in ('completed', 'failed')
      )
      select *, to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_time from activities
       ${conditions.length === 0 ? sql`` : sql`where ${sql.join(conditions, sql` and `)}`}
       order by occurred_at desc, source_order desc, sort_id desc limit ${query.limit}
    `)
    return (result.rows as unknown as ActivityRow[]).map((row) => ({
      id: row.id,
      origin: row.origin,
      action: row.action,
      actor:
        row.actor_kind === 'user'
          ? { kind: 'user', userId: row.actor_user_id! }
          : { kind: 'system', source: row.actor_source! },
      target: { type: row.target_type, id: row.target_id },
      beforeRevisionId: row.before_revision_id,
      afterRevisionId: row.after_revision_id,
      reason: row.reason,
      details: row.details,
      requestId: row.request_id,
      occurredAt: row.cursor_time,
    }))
  }
}
