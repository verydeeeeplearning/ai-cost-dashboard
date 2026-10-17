import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionWorkflowRepository } from '@/application/enterprise/ports/decision-workflow-repository'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  assertEnterpriseTimestamp,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  DecisionWorkflowIdentity,
  DecisionWorkflowKind,
} from '@/domain/enterprise/decision-workflow'
import {
  decisionWorkflowIdentitySchema,
  decisionWorkflowRevisionSchema,
  decisionWorkflowRevisionHash,
} from '@/infrastructure/persistence/decision-workflow-schema'
import type { PlatformDatabase } from './platform-database'

const iso = (value: unknown) => new Date(String(value)).toISOString()

export class DrizzleDecisionWorkflowRepository implements DecisionWorkflowRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private requireWrite() {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private identity(row: Record<string, unknown>): DecisionWorkflowIdentity {
    return decisionWorkflowIdentitySchema.parse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      kind: row.kind,
      naturalKey: row.natural_key,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdBy: row.created_by,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    })
  }
  async insert(value: DecisionWorkflowIdentity): Promise<void> {
    this.requireWrite()
    const v = decisionWorkflowIdentitySchema.parse(value)
    if (v.currentRevisionId !== null || v.generation !== 0 || v.createdAt !== v.updatedAt)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_workflow_records (id,organization_id,data_mode,kind,natural_key,generation,created_by,created_at,updated_at) values (${v.id},${v.organizationId},${v.dataMode},${v.kind},${v.naturalKey},0,${v.createdBy},${new Date(v.createdAt)},${new Date(v.updatedAt)})`,
    )
  }
  async getById(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const result = await this.database.execute(
      sql`select * from enterprise_workflow_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return result.rows[0] ? this.identity(result.rows[0]) : null
  }
  async findByNaturalKey(scope: EnterpriseScope, kind: DecisionWorkflowKind, naturalKey: string) {
    assertEnterpriseScope(scope)
    const result = await this.database.execute(
      sql`select * from enterprise_workflow_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and kind=${kind} and natural_key=${naturalKey}`,
    )
    return result.rows[0] ? this.identity(result.rows[0]) : null
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const rows = await this.database.execute(
      sql`select * from enterprise_workflow_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    return this.revision(row)
  }
  private revision(row: Record<string, unknown>) {
    const parsed = decisionWorkflowRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const v = parsed.data
    const columns = {
      id: v.id,
      organization_id: v.organizationId,
      data_mode: v.dataMode,
      entity_id: v.entityId,
      kind: v.kind,
      state: v.fields.state,
      revision_no: v.revisionNo,
      parent_revision_id: v.parentRevisionId,
      schema_version: v.schemaVersion,
      payload_hash: v.payloadHash,
      case_revision_id: v.caseRevisionId,
      evaluation_run_id: v.evaluationRunId,
      decision_record_id: v.decisionRecordId,
      created_by: v.createdBy,
    }
    if (
      Object.entries(columns).some(([key, value]) => row[key] !== value) ||
      Date.parse(iso(row.created_at)) !== Date.parse(v.createdAt) ||
      decisionWorkflowRevisionHash(v) !== v.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return v
  }
  async currentWorkItems(scope: EnterpriseScope) {
    assertEnterpriseScope(scope)
    const rows = await this.database.execute(sql`
      select to_jsonb(e) as identity,to_jsonb(r) as revision
      from enterprise_workflow_records e left join enterprise_workflow_revisions r
        on r.id=e.current_revision_id and r.entity_id=e.id
        and r.organization_id=e.organization_id and r.data_mode=e.data_mode
      where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode}
        and e.kind='work_item' and e.current_revision_id is not null order by e.id limit 501`)
    if (rows.rows.length > 500)
      throw new PlatformError('VALIDATION_REQUIRED', 'WORK_ITEM_LIST_LIMIT')
    return rows.rows.map((row) => {
      if (
        !row.identity ||
        typeof row.identity !== 'object' ||
        Array.isArray(row.identity) ||
        !row.revision ||
        typeof row.revision !== 'object' ||
        Array.isArray(row.revision)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const identity = this.identity(Object.fromEntries(Object.entries(row.identity)))
      const revision = this.revision(Object.fromEntries(Object.entries(row.revision)))
      if (
        identity.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() ||
        identity.dataMode !== scope.dataMode ||
        revision.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() ||
        revision.dataMode !== scope.dataMode ||
        identity.kind !== 'work_item' ||
        revision.kind !== 'work_item' ||
        revision.schemaVersion !== 1 ||
        identity.currentRevisionId !== revision.id ||
        identity.id !== revision.entityId ||
        identity.generation !== revision.revisionNo
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { identity, revision }
    })
  }
  async list(scope: EnterpriseScope, query: Parameters<DecisionWorkflowRepository['list']>[1]) {
    assertEnterpriseScope(scope)
    if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 99)
      throw new PlatformError('MALFORMED_REQUEST')
    const cursor = query.cursor
    if (cursor) {
      assertEnterpriseUuid(cursor.id)
      assertEnterpriseTimestamp(cursor.updatedAt, 'cursor.updatedAt')
    }
    const after = cursor
      ? sql`and (updated_at<${new Date(cursor.updatedAt)} or (updated_at=${new Date(cursor.updatedAt)} and id>${cursor.id}::uuid))`
      : sql``
    const rows = await this.database.execute(
      sql`select * from enterprise_workflow_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and kind=${query.kind} ${after} order by updated_at desc,id limit ${query.limit}`,
    )
    return rows.rows.map((row) => this.identity(row))
  }
  async appendRevision(
    scope: EnterpriseScope,
    input: Parameters<DecisionWorkflowRepository['appendRevision']>[1],
  ): Promise<boolean> {
    this.requireWrite()
    const v = decisionWorkflowRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, v)
    if (decisionWorkflowRevisionHash(v) !== v.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const rows = await this.database.execute(
      sql`select * from enterprise_workflow_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${v.entityId} for update`,
    )
    if (!rows.rows[0]) throw new PlatformError('NOT_FOUND')
    const head = this.identity(rows.rows[0])
    if (
      head.currentRevisionId !== input.expectedRevisionId ||
      head.generation !== input.expectedGeneration
    )
      return false
    if (
      v.kind !== head.kind ||
      v.parentRevisionId !== head.currentRevisionId ||
      v.revisionNo !== head.generation + 1 ||
      Date.parse(v.createdAt) < Date.parse(head.updatedAt)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_workflow_revisions (id,organization_id,data_mode,entity_id,kind,state,revision_no,parent_revision_id,schema_version,payload_hash,payload,case_revision_id,evaluation_run_id,decision_record_id,created_by,created_at) values (${v.id},${v.organizationId},${v.dataMode},${v.entityId},${v.kind},${v.fields.state},${v.revisionNo},${v.parentRevisionId},${v.schemaVersion},${v.payloadHash},${JSON.stringify(v)}::jsonb,${v.caseRevisionId},${v.evaluationRunId},${v.decisionRecordId},${v.createdBy},${new Date(v.createdAt)})`,
    )
    const updated = await this.database.execute(
      sql`update enterprise_workflow_records set current_revision_id=${v.id},generation=${v.revisionNo},updated_at=${new Date(v.createdAt)} where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${v.entityId} and generation=${input.expectedGeneration} and current_revision_id is not distinct from ${input.expectedRevisionId}::uuid returning id`,
    )
    if (updated.rows.length !== 1) throw new PlatformError('REVISION_CONFLICT')
    return true
  }
}
