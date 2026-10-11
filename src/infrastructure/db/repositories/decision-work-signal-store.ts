import 'server-only'
import { sql } from 'drizzle-orm'
import type { PlatformDatabase } from './platform-database'
import type {
  DecisionWorkSignalStore,
  StoredDecisionWorkSignal,
} from '@/application/enterprise/ports/decision-work-signal-store'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  decisionWorkSignalSchema,
  decisionWorkSignalHash,
} from '@/infrastructure/persistence/decision-work-signal-schema'
export class DrizzleDecisionWorkSignalStore implements DecisionWorkSignalStore {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(raw: unknown) {
    const parsed = decisionWorkSignalSchema.safeParse(raw)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const v = parsed.data
    if (decisionWorkSignalHash(v) !== v.payloadHash) throw new PlatformError('INTEGRITY_VIOLATION')
    return v
  }
  private row(row: Record<string, unknown>, scope: EnterpriseScope, id?: string) {
    const v = this.parse(row.document)
    if (
      v.organizationId !== scope.organizationId ||
      v.dataMode !== scope.dataMode ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.workItemId !== row.work_item_id ||
      v.workflowRevisionId !== row.workflow_revision_id ||
      v.payloadHash !== row.payload_hash ||
      (id !== undefined && v.workItemId !== id)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return v
  }
  async hasSource(scope: EnterpriseScope, id: string, sourceRevisionId: string) {
    const r = await this.db.execute(
      sql`select 1 from enterprise_work_signal_revisions where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and work_item_id=${id}::uuid and document->'occurrence'->'lastSample'->'source'->>'revisionId'=${sourceRevisionId} limit 1`,
    )
    return r.rows.length === 1
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    const r = await this.db.execute(
      sql`select * from enterprise_work_signal_revisions where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and workflow_revision_id=${id}::uuid`,
    )
    return r.rows[0] ? this.row(r.rows[0], scope) : null
  }
  async get(scope: EnterpriseScope, id: string) {
    const r = await this.db.execute(
      sql`select s.* from enterprise_workflow_records w join enterprise_work_signal_revisions s on s.workflow_revision_id=w.current_revision_id and s.work_item_id=w.id and s.organization_id=w.organization_id and s.data_mode=w.data_mode where w.organization_id=${scope.organizationId}::uuid and w.data_mode=${scope.dataMode} and w.id=${id}::uuid and w.kind='work_item'`,
    )
    return r.rows[0] ? this.row(r.rows[0], scope, id) : null
  }
  async find(scope: EnterpriseScope, key: string) {
    const r = await this.db.execute(
      sql`select id from enterprise_workflow_records where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and kind='work_item' and natural_key=${key}`,
    )
    return r.rows[0] ? this.get(scope, String(r.rows[0].id)) : null
  }
  async list(scope: EnterpriseScope, limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 99)
      throw new PlatformError('MALFORMED_REQUEST')
    const r = await this.db.execute(
      sql`select s.* from enterprise_workflow_records w join enterprise_work_signal_revisions s on s.workflow_revision_id=w.current_revision_id and s.work_item_id=w.id and s.organization_id=w.organization_id and s.data_mode=w.data_mode where w.organization_id=${scope.organizationId}::uuid and w.data_mode=${scope.dataMode} and w.kind='work_item' order by w.updated_at desc,w.id limit ${limit}`,
    )
    return r.rows.map((row) => this.row(row, scope))
  }
  async append(value: StoredDecisionWorkSignal) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const v = this.parse(value)
    await this.db.execute(
      sql`insert into enterprise_work_signal_revisions (workflow_revision_id,work_item_id,organization_id,data_mode,payload_hash,document) values (${v.workflowRevisionId}::uuid,${v.workItemId}::uuid,${v.organizationId}::uuid,${v.dataMode},${v.payloadHash},${JSON.stringify(v)}::jsonb)`,
    )
  }
}
