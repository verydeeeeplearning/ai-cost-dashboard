import 'server-only'
import { sql } from 'drizzle-orm'
import type { WorkloadSplitPolicyRepository } from '@/application/enterprise/ports/workload-mapping-repository'
import type { BusinessServiceRepository } from '@/application/enterprise/ports/business-service-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertWorkloadSplitPolicy,
  type WorkloadSplitPolicyRevision,
} from '@/domain/enterprise/workload-mapping'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  workloadSplitIdentitySchema,
  workloadSplitRevisionSchema,
  workloadMappingHash,
} from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import type { PlatformDatabase } from './platform-database'
import {
  workloadIso as iso,
  workloadSameId as same,
  workloadNullableId as nullable,
} from './workload-mapping-support'
export type WorkloadSplitSourceReader = Pick<
  BusinessServiceRepository,
  'getProjectWorkload' | 'getRevision'
>
/** source reader와 database는 같은 transaction을 사용한다. */
export class DrizzleWorkloadSplitPolicyRepository implements WorkloadSplitPolicyRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly sources?: WorkloadSplitSourceReader,
  ) {}
  private write() {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private source() {
    if (!this.sources) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return this.sources
  }
  private identity(row: Record<string, unknown>) {
    return workloadSplitIdentitySchema.parse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      projectId: row.project_id,
      projectWorkloadId: row.project_workload_id,
      scenarioRevisionId: row.scenario_revision_id,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      createdBy: row.created_by,
      archivedAt: row.archived_at === null ? null : iso(row.archived_at),
    })
  }
  async getById(scope: EnterpriseScope, id: string) {
    const rows = await this.database.execute(
      sql`select * from workload_split_policies where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return rows.rows[0] ? this.identity(rows.rows[0]) : null
  }
  async insert(input: Parameters<WorkloadSplitPolicyRepository['insert']>[0]) {
    this.write()
    const v = workloadSplitIdentitySchema.parse(input)
    if (v.currentRevisionId !== null || v.generation !== 0 || v.archivedAt !== null)
      throw new PlatformError('VALIDATION_FAILED')
    const source = await this.source().getProjectWorkload(
      v,
      v.projectWorkloadId,
      v.scenarioRevisionId,
    )
    if (!source || !same(source.projectId, v.projectId)) throw new PlatformError('NOT_FOUND')
    await this.database.execute(
      sql`insert into workload_split_policies (id,organization_id,data_mode,project_id,project_workload_id,scenario_revision_id,generation,created_by,created_at,updated_at) values (${v.id},${v.organizationId},${v.dataMode},${v.projectId},${v.projectWorkloadId},${v.scenarioRevisionId},0,${v.createdBy},${new Date(v.createdAt)},${new Date(v.updatedAt)})`,
    )
  }
  private async validate(r: WorkloadSplitPolicyRevision, writing: boolean) {
    const fail = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    const source = await this.source().getProjectWorkload(
      r,
      r.projectWorkloadId,
      r.scenarioRevisionId,
    )
    if (!source) throw fail()
    try {
      assertWorkloadSplitPolicy(r, source)
    } catch {
      throw fail()
    }
    for (const a of r.allocations) {
      const s = await this.source().getRevision(r, a.serviceRevisionId)
      if (
        !s ||
        !same(s.entityId, a.serviceId) ||
        Date.parse(r.sourceQuantity.period.start) < Date.parse(s.effectivePeriod.start) ||
        Date.parse(r.sourceQuantity.period.end) > Date.parse(s.effectivePeriod.end) ||
        r.sourceQuantity.period.timeZone !== s.effectivePeriod.timeZone
      )
        throw fail()
    }
  }
  private async revision(row: Record<string, unknown>) {
    const result = workloadSplitRevisionSchema.safeParse(row.payload)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const r = result.data
    const expected = {
      id: r.id,
      organization_id: r.organizationId,
      data_mode: r.dataMode,
      policy_id: r.entityId,
      project_id: r.projectId,
      project_workload_id: r.projectWorkloadId,
      scenario_revision_id: r.scenarioRevisionId,
      revision_no: r.revisionNo,
      parent_revision_id: r.parentRevisionId,
      schema_version: r.schemaVersion,
      payload_hash: r.payloadHash,
      source_quantity: r.sourceQuantity.value,
      unallocated_quantity: r.unallocatedQuantity,
      unallocated_share: r.unallocatedShare,
      created_by: r.createdBy,
    }
    if (
      Object.entries(expected).some(([key, value]) => row[key] !== value) ||
      iso(row.created_at) !== r.createdAt ||
      workloadMappingHash(r) !== r.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.validate(r, false)
    const rows = await this.database.execute(
      sql`select * from workload_split_allocations where organization_id=${r.organizationId} and data_mode=${r.dataMode} and policy_revision_id=${r.id}`,
    )
    if (
      rows.rows.length !== r.allocations.length ||
      r.allocations.some(
        (a) =>
          !rows.rows.some(
            (v) =>
              same(v.service_id, a.serviceId) &&
              same(v.service_revision_id, a.serviceRevisionId) &&
              Decimal.parse(String(v.quantity)).equals(Decimal.parse(a.quantity)) &&
              Decimal.parse(String(v.share)).equals(Decimal.parse(a.share)),
          ),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return r
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    const rows = await this.database.execute(
      sql`select * from workload_split_policy_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return rows.rows[0] ? this.revision(rows.rows[0]) : null
  }
  async listRevisions(scope: EnterpriseScope, id: string, limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const rows = await this.database.execute(
      sql`select * from workload_split_policy_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and policy_id=${id} order by revision_no desc limit ${limit}`,
    )
    return Promise.all(rows.rows.map((r) => this.revision(r)))
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<WorkloadSplitPolicyRepository['saveRevision']>[1],
  ) {
    this.write()
    const rows = await this.database.execute(
        sql`select * from workload_split_policies where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${input.revision.entityId} for update`,
      ),
      row = rows.rows[0]
    if (!row) throw new PlatformError('NOT_FOUND')
    if (
      row.generation !== input.expectedGeneration ||
      !nullable(row.current_revision_id, input.expectedRevisionId)
    )
      return false
    const r = workloadSplitRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, r)
    if (
      row.archived_at !== null ||
      !same(r.projectId, row.project_id) ||
      !same(r.projectWorkloadId, row.project_workload_id) ||
      !same(r.scenarioRevisionId, row.scenario_revision_id) ||
      r.revisionNo !== input.expectedGeneration + 1 ||
      !nullable(r.parentRevisionId, input.expectedRevisionId)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (workloadMappingHash(r) !== r.payloadHash) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.validate(r, true)
    await this.database.execute(
      sql`insert into workload_split_policy_revisions (id,organization_id,data_mode,policy_id,project_id,project_workload_id,scenario_revision_id,revision_no,parent_revision_id,schema_version,payload_hash,source_quantity,unallocated_quantity,unallocated_share,payload,created_by,created_at) values (${r.id},${r.organizationId},${r.dataMode},${r.entityId},${r.projectId},${r.projectWorkloadId},${r.scenarioRevisionId},${r.revisionNo},${r.parentRevisionId},${r.schemaVersion},${r.payloadHash},${r.sourceQuantity.value},${r.unallocatedQuantity},${r.unallocatedShare},${JSON.stringify(r)}::jsonb,${r.createdBy},${new Date(r.createdAt)})`,
    )
    for (const a of r.allocations)
      await this.database.execute(
        sql`insert into workload_split_allocations (organization_id,data_mode,policy_revision_id,service_id,service_revision_id,quantity,share) values (${r.organizationId},${r.dataMode},${r.id},${a.serviceId},${a.serviceRevisionId},${a.quantity},${a.share})`,
      )
    await this.database.execute(
      sql`update workload_split_policies set current_revision_id=${r.id},generation=generation+1,updated_at=${new Date(r.createdAt)} where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${r.entityId}`,
    )
    return true
  }
}
