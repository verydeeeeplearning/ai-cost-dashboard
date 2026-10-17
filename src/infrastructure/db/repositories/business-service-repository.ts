import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { sql } from 'drizzle-orm'
import type { BusinessServiceRepository } from '@/application/enterprise/ports/business-service-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { BusinessService, BusinessServiceRevision } from '@/domain/enterprise/business-service'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertServiceWorkloadBindingRevision,
  type ExistingProjectWorkload,
  type ServiceWorkloadBinding,
  type ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
import {
  businessServiceSchema,
  businessServiceRevisionSchema,
  computeBusinessServiceRevisionHash,
  computeServiceWorkloadBindingHash,
  existingProjectWorkloadSchema,
  serviceWorkloadBindingSchema,
  serviceWorkloadBindingRevisionSchema,
} from '@/infrastructure/persistence/business-service-schema'
import { assertWorkloadSplitMatches } from '@/domain/enterprise/workload-mapping'
import { DrizzleWorkloadSplitPolicyRepository } from './workload-split-policy-repository'
import { fixedWorkloadScenarioInput } from './workload-mapping-support'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseMeasurementRepository } from './enterprise-measurement-repository'
import { DrizzleOrganizationalUnitReferenceRepository } from './organizational-unit-reference-repository'

type Row = Record<string, unknown>
const iso = (value: unknown) => new Date(value as Date | string).toISOString()
const sameId = (left: unknown, right: unknown) =>
  String(left).toLowerCase() === String(right).toLowerCase()
const nullableId = (left: unknown, right: unknown) =>
  left === null || right === null ? left === right : sameId(left, right)

export class DrizzleBusinessServiceRepository implements BusinessServiceRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private requireWrite(): void {
    if (!this.inWriteTransaction)
      throw new Error('업무 쓰기는 쓰기 트랜잭션에서만 사용할 수 있습니다.')
  }
  private identity(row: Row): BusinessService {
    return businessServiceSchema.parse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      createdBy: row.created_by,
      archivedAt: row.archived_at === null ? null : iso(row.archived_at),
    })
  }
  private async serviceRevision(row: Row): Promise<BusinessServiceRevision> {
    return memoReadonlyFixedProof(
      this.database,
      'service',
      {
        kind: 'business_service/1',
        organizationId: row.organization_id,
        dataMode: row.data_mode,
        row,
      },
      () => this.serviceRevisionProof(row),
    )
  }
  private async serviceRevisionProof(row: Row): Promise<BusinessServiceRevision> {
    const result = businessServiceRevisionSchema.safeParse(row.payload)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const revision = result.data
    if (
      computeBusinessServiceRevisionHash(revision) !== revision.payloadHash ||
      !this.metadataMatches(row, revision, 'service_id') ||
      row.name !== revision.name ||
      row.lifecycle_state !== revision.lifecycleState ||
      Date.parse(iso(row.period_start)) !== Date.parse(revision.effectivePeriod.start) ||
      Date.parse(iso(row.period_end)) !== Date.parse(revision.effectivePeriod.end)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.serviceReferences(revision, false)
    return revision
  }
  private async serviceReferences(
    revision: BusinessServiceRevision,
    writing: boolean,
  ): Promise<void> {
    const failure = () => new PlatformError(writing ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION')
    if (revision.organizationalUnitId !== null) {
      const unit = await new DrizzleOrganizationalUnitReferenceRepository(this.database).getById(
        revision,
        revision.organizationalUnitId,
      )
      if (!unit) throw failure()
    }
    if (
      revision.outcomeDefinitionRevisionIds.length === 0 &&
      revision.requirementRevisionId === null
    )
      return
    const measurements = new DrizzleEnterpriseMeasurementRepository(this.database)
    for (const id of revision.outcomeDefinitionRevisionIds) {
      const definition = await measurements.getOutcomeDefinition(revision, id)
      if (definition === null || !sameId(definition.serviceId, revision.entityId)) throw failure()
      if (revision.lifecycleState === 'active' && definition.status !== 'complete')
        throw new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    }
    if (revision.requirementRevisionId !== null) {
      const requirement = await measurements.getRequirement(
        revision,
        revision.requirementRevisionId,
      )
      if (requirement === null || !sameId(requirement.serviceId, revision.entityId)) throw failure()
      if (
        !revision.outcomeDefinitionRevisionIds.some((id) =>
          sameId(id, requirement.definitionRevisionId),
        ) ||
        (revision.lifecycleState === 'active' && requirement.status !== 'complete')
      )
        throw new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    }
    if (!writing) {
      const outcomes = await this.database.execute(
        sql`select definition_revision_id from business_service_outcome_definitions where organization_id=${revision.organizationId} and data_mode=${revision.dataMode} and service_id=${revision.entityId} and service_revision_id=${revision.id}`,
      )
      const requirements = await this.database.execute(
        sql`select requirement_revision_id from business_service_requirements where organization_id=${revision.organizationId} and data_mode=${revision.dataMode} and service_id=${revision.entityId} and service_revision_id=${revision.id}`,
      )
      if (
        outcomes.rows.length !== revision.outcomeDefinitionRevisionIds.length ||
        revision.outcomeDefinitionRevisionIds.some(
          (id) => !outcomes.rows.some((row) => sameId(row.definition_revision_id, id)),
        ) ||
        requirements.rows.length !== (revision.requirementRevisionId === null ? 0 : 1) ||
        (revision.requirementRevisionId !== null &&
          !sameId(requirements.rows[0]?.requirement_revision_id, revision.requirementRevisionId))
      )
        throw failure()
    }
  }
  private metadataMatches(
    row: Row,
    revision: BusinessServiceRevision | ServiceWorkloadBindingRevision,
    owner: string,
  ): boolean {
    return (
      sameId(row.id, revision.id) &&
      sameId(row.organization_id, revision.organizationId) &&
      sameId(row[owner], revision.entityId) &&
      row.data_mode === revision.dataMode &&
      row.revision_no === revision.revisionNo &&
      nullableId(row.parent_revision_id, revision.parentRevisionId) &&
      row.schema_version === revision.schemaVersion &&
      row.payload_hash === revision.payloadHash &&
      sameId(row.created_by, revision.createdBy) &&
      Date.parse(iso(row.created_at)) === Date.parse(revision.createdAt)
    )
  }
  async insert(service: BusinessService): Promise<void> {
    this.requireWrite()
    const value = businessServiceSchema.parse(service)
    if (value.generation !== 0 || value.currentRevisionId !== null)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database
      .execute(sql`insert into business_services (id,organization_id,data_mode,current_revision_id,generation,created_by,created_at,updated_at,archived_at)
      values (${value.id},${value.organizationId},${value.dataMode},null,0,${value.createdBy},${new Date(value.createdAt)},${new Date(value.updatedAt)},${value.archivedAt === null ? null : new Date(value.archivedAt)})`)
  }
  async getById(scope: EnterpriseScope, serviceId: string): Promise<BusinessService | null> {
    const result = await this.database.execute(
      sql`select * from business_services where id=${serviceId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return result.rows[0] === undefined ? null : this.identity(result.rows[0])
  }
  async getRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<BusinessServiceRevision | null> {
    const result = await this.database.execute(
      sql`select * from business_service_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return result.rows[0] === undefined ? null : this.serviceRevision(result.rows[0])
  }
  async list(
    scope: EnterpriseScope,
    input: { limit: number; after?: { updatedAt: string; id: string } },
  ): Promise<readonly BusinessService[]> {
    this.limit(input.limit)
    const result = await this.database
      .execute(sql`select * from business_services where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      ${input.after === undefined ? sql`` : sql`and (updated_at,id)<(${new Date(input.after.updatedAt)},${input.after.id}::uuid)`} order by updated_at desc,id desc limit ${input.limit}`)
    return result.rows.map((row) => this.identity(row))
  }
  async listRevisions(
    scope: EnterpriseScope,
    serviceId: string,
    limit: number,
  ): Promise<readonly BusinessServiceRevision[]> {
    this.limit(limit)
    const result = await this.database.execute(
      sql`select * from business_service_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and service_id=${serviceId} order by revision_no desc limit ${limit}`,
    )
    return Promise.all(result.rows.map((row) => this.serviceRevision(row)))
  }
  private limit(value: number): void {
    if (!Number.isSafeInteger(value) || value < 1 || value > 100)
      throw new PlatformError('VALIDATION_FAILED')
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<BusinessServiceRepository['saveRevision']>[1],
  ): Promise<boolean> {
    this.requireWrite()
    const result = await this.database.execute(
      sql`select * from business_services where id=${input.serviceId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    const row = result.rows[0]
    if (row === undefined) throw new PlatformError('NOT_FOUND')
    if (
      row.generation !== input.expectedGeneration ||
      !nullableId(row.current_revision_id, input.expectedRevisionId)
    )
      return false
    const revision = businessServiceRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, revision)
    if (
      !sameId(revision.entityId, input.serviceId) ||
      revision.revisionNo !== input.expectedGeneration + 1 ||
      !nullableId(revision.parentRevisionId, input.expectedRevisionId)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (computeBusinessServiceRevisionHash(revision) !== revision.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (revision.operatingModelRevisionId !== null)
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '운영 모델 개정의 검증 저장소가 아직 준비되지 않았습니다.',
      )
    await this.serviceReferences(revision, true)
    if (row.archived_at !== null) throw new PlatformError('VALIDATION_FAILED')
    await this.database
      .execute(sql`insert into business_service_revisions (id,organization_id,service_id,data_mode,revision_no,parent_revision_id,schema_version,payload_hash,name,lifecycle_state,period_start,period_end,payload,created_by,created_at)
      values (${revision.id},${scope.organizationId},${input.serviceId},${scope.dataMode},${revision.revisionNo},${revision.parentRevisionId},${revision.schemaVersion},${revision.payloadHash},${revision.name},${revision.lifecycleState},${new Date(revision.effectivePeriod.start)},${new Date(revision.effectivePeriod.end)},${JSON.stringify(revision)}::jsonb,${revision.createdBy},${new Date(revision.createdAt)})`)
    for (const definitionId of revision.outcomeDefinitionRevisionIds)
      await this.database.execute(
        sql`insert into business_service_outcome_definitions (organization_id,data_mode,service_id,service_revision_id,definition_revision_id) values (${scope.organizationId},${scope.dataMode},${input.serviceId},${revision.id},${definitionId})`,
      )
    if (revision.requirementRevisionId !== null)
      await this.database.execute(
        sql`insert into business_service_requirements (organization_id,data_mode,service_id,service_revision_id,requirement_revision_id) values (${scope.organizationId},${scope.dataMode},${input.serviceId},${revision.id},${revision.requirementRevisionId})`,
      )
    await this.database.execute(
      sql`update business_services set current_revision_id=${revision.id},generation=generation+1,updated_at=${new Date(revision.createdAt)} where id=${input.serviceId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return true
  }
  async registerProjectWorkload(source: ExistingProjectWorkload): Promise<void> {
    this.requireWrite()
    const value = existingProjectWorkloadSchema.parse(source)
    const result = await this.database
      .execute(sql`select r.input,r.input_hash from scenario_revisions r join scenarios s on s.id=r.scenario_id and s.organization_id=r.organization_id
      where r.id=${value.scenarioRevisionId} and r.organization_id=${value.organizationId} and s.project_id=${value.projectId}`)
    const row = result.rows[0]
    if (row === undefined) throw new PlatformError('NOT_FOUND')
    const input = fixedWorkloadScenarioInput(row.input, row.input_hash)
    if (!input.workloads.some((workload) => workload.workloadId === value.templateWorkloadId))
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into project_workloads (id,organization_id,project_id,data_mode) values (${value.projectWorkloadId},${value.organizationId},${value.projectId},${value.dataMode}) on conflict (id) do nothing`,
    )
    const owner = await this.database.execute(
      sql`select id from project_workloads where id=${value.projectWorkloadId} and organization_id=${value.organizationId} and project_id=${value.projectId} and data_mode=${value.dataMode} for update`,
    )
    if (owner.rows.length !== 1) throw new PlatformError('NOT_FOUND')
    const previous = await this.getProjectWorkload(
      value,
      value.projectWorkloadId,
      value.scenarioRevisionId,
    )
    if (previous !== null) {
      const normalize = (entry: ExistingProjectWorkload) => ({
        ...entry,
        quantity: {
          ...entry.quantity,
          period: {
            ...entry.quantity.period,
            start: iso(entry.quantity.period.start),
            end: iso(entry.quantity.period.end),
          },
        },
      })
      if (canonicalJson(normalize(previous)) !== canonicalJson(normalize(value)))
        throw new PlatformError('REVISION_CONFLICT')
      return
    }
    await this.database
      .execute(sql`insert into project_workload_mappings (organization_id,project_id,project_workload_id,scenario_revision_id,data_mode,template_workload_id,source_input_hash,quantity,unit,period_start,period_end,time_zone,population_id)
      values (${value.organizationId},${value.projectId},${value.projectWorkloadId},${value.scenarioRevisionId},${value.dataMode},${value.templateWorkloadId},${row.input_hash},${value.quantity.value},${value.quantity.unit},${new Date(value.quantity.period.start)},${new Date(value.quantity.period.end)},${value.quantity.period.timeZone},${value.quantity.populationId})`)
  }
  async getProjectWorkload(
    scope: EnterpriseScope,
    projectWorkloadId: string,
    scenarioRevisionId: string,
  ): Promise<ExistingProjectWorkload | null> {
    const result = await this.database
      .execute(sql`select m.*,r.input,r.input_hash from project_workload_mappings m join scenario_revisions r on r.organization_id=m.organization_id and r.id=m.scenario_revision_id
      where m.organization_id=${scope.organizationId} and m.data_mode=${scope.dataMode} and m.project_workload_id=${projectWorkloadId} and m.scenario_revision_id=${scenarioRevisionId}`)
    const row = result.rows[0]
    if (row === undefined) return null
    if (row.source_input_hash !== row.input_hash) throw new PlatformError('INTEGRITY_VIOLATION')
    const input = fixedWorkloadScenarioInput(row.input, row.input_hash)
    if (!input.workloads.some((w) => w.workloadId === row.template_workload_id))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return existingProjectWorkloadSchema.parse({
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      projectId: row.project_id,
      projectWorkloadId: row.project_workload_id,
      scenarioRevisionId: row.scenario_revision_id,
      templateWorkloadId: row.template_workload_id,
      quantity: {
        value: row.quantity,
        unit: row.unit,
        period: { start: iso(row.period_start), end: iso(row.period_end), timeZone: row.time_zone },
        populationId: row.population_id,
      },
    })
  }
  async insertWorkloadBinding(binding: ServiceWorkloadBinding): Promise<void> {
    this.requireWrite()
    const value = serviceWorkloadBindingSchema.parse(binding)
    if (value.generation !== 0 || value.currentRevisionId !== null)
      throw new PlatformError('VALIDATION_FAILED')
    const source = await this.getProjectWorkload(
      value,
      value.projectWorkloadId,
      value.scenarioRevisionId,
    )
    if (source === null || !sameId(source.projectId, value.projectId))
      throw new PlatformError('NOT_FOUND')
    await this.database
      .execute(sql`insert into service_workload_bindings (id,organization_id,data_mode,project_id,project_workload_id,scenario_revision_id,current_revision_id,generation,created_by,created_at,updated_at,archived_at)
      values (${value.id},${value.organizationId},${value.dataMode},${value.projectId},${value.projectWorkloadId},${value.scenarioRevisionId},null,0,${value.createdBy},${new Date(value.createdAt)},${new Date(value.updatedAt)},${value.archivedAt === null ? null : new Date(value.archivedAt)})`)
  }
  async saveWorkloadBinding(
    scope: EnterpriseScope,
    input: Parameters<BusinessServiceRepository['saveWorkloadBinding']>[1],
  ): Promise<boolean> {
    this.requireWrite()
    const result = await this.database.execute(
      sql`select * from service_workload_bindings where id=${input.revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    const row = result.rows[0]
    if (row === undefined) throw new PlatformError('NOT_FOUND')
    if (
      row.generation !== input.expectedGeneration ||
      !nullableId(row.current_revision_id, input.expectedRevisionId)
    )
      return false
    const revision = serviceWorkloadBindingRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, revision)
    if (
      !sameId(revision.projectId, row.project_id) ||
      !sameId(revision.projectWorkloadId, row.project_workload_id) ||
      !sameId(revision.scenarioRevisionId, row.scenario_revision_id) ||
      revision.revisionNo !== input.expectedGeneration + 1 ||
      !nullableId(revision.parentRevisionId, input.expectedRevisionId)
    )
      throw new PlatformError('VALIDATION_FAILED')
    const source = await this.getProjectWorkload(
      scope,
      revision.projectWorkloadId,
      revision.scenarioRevisionId,
    )
    if (source === null) throw new PlatformError('NOT_FOUND')
    assertServiceWorkloadBindingRevision(revision, source)
    if (computeServiceWorkloadBindingHash(revision) !== revision.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (revision.splitPolicyRevisionId !== null) {
      const policy = await new DrizzleWorkloadSplitPolicyRepository(
        this.database,
        false,
        this,
      ).getRevision(scope, revision.splitPolicyRevisionId)
      if (policy === null) throw new PlatformError('NOT_FOUND')
      assertWorkloadSplitMatches(policy, revision, source)
    }
    for (const allocation of revision.allocations) {
      const service = await this.getRevision(scope, allocation.serviceRevisionId)
      if (service === null || !sameId(service.entityId, allocation.serviceId))
        throw new PlatformError('NOT_FOUND')
    }
    await this.database
      .execute(sql`insert into service_workload_binding_revisions (id,organization_id,data_mode,binding_id,revision_no,parent_revision_id,schema_version,payload_hash,source_quantity,unallocated_quantity,unallocated_share,split_policy_revision_id,payload,created_by,created_at)
      values (${revision.id},${scope.organizationId},${scope.dataMode},${revision.entityId},${revision.revisionNo},${revision.parentRevisionId},${revision.schemaVersion},${revision.payloadHash},${revision.sourceQuantity.value},${revision.unallocatedQuantity},${revision.unallocatedShare},${revision.splitPolicyRevisionId},${JSON.stringify(revision)}::jsonb,${revision.createdBy},${new Date(revision.createdAt)})`)
    for (const allocation of revision.allocations)
      await this.database
        .execute(sql`insert into service_workload_allocations (organization_id,data_mode,binding_revision_id,service_id,service_revision_id,quantity,share)
      values (${scope.organizationId},${scope.dataMode},${revision.id},${allocation.serviceId},${allocation.serviceRevisionId},${allocation.quantity},${allocation.share})`)
    await this.database.execute(
      sql`update service_workload_bindings set current_revision_id=${revision.id},generation=generation+1,updated_at=${new Date(revision.createdAt)} where id=${revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return true
  }
  private async bindingRevision(
    row: Row,
    scope: EnterpriseScope,
  ): Promise<ServiceWorkloadBindingRevision> {
    const result = serviceWorkloadBindingRevisionSchema.safeParse(row.payload)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const revision = result.data
    if (
      !this.metadataMatches(row, revision, 'binding_id') ||
      computeServiceWorkloadBindingHash(revision) !== revision.payloadHash ||
      row.source_quantity !== revision.sourceQuantity.value ||
      row.unallocated_quantity !== revision.unallocatedQuantity ||
      row.unallocated_share !== revision.unallocatedShare ||
      !nullableId(row.split_policy_revision_id, revision.splitPolicyRevisionId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const source = await this.getProjectWorkload(
      scope,
      revision.projectWorkloadId,
      revision.scenarioRevisionId,
    )
    if (source === null) throw new PlatformError('INTEGRITY_VIOLATION')
    try {
      assertServiceWorkloadBindingRevision(revision, source)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (revision.splitPolicyRevisionId !== null) {
      const policy = await new DrizzleWorkloadSplitPolicyRepository(
        this.database,
        false,
        this,
      ).getRevision(scope, revision.splitPolicyRevisionId)
      if (policy === null) throw new PlatformError('INTEGRITY_VIOLATION')
      try {
        assertWorkloadSplitMatches(policy, revision, source)
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    const allocations = await this.database.execute(
      sql`select organization_id,data_mode,service_id,service_revision_id,quantity,share from service_workload_allocations where binding_revision_id=${revision.id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by service_id`,
    )
    if (
      allocations.rows.length !== revision.allocations.length ||
      revision.allocations.some(
        (expected) =>
          !allocations.rows.some(
            (actual) =>
              sameId(actual.organization_id, expected.organizationId) &&
              actual.data_mode === expected.dataMode &&
              sameId(actual.service_id, expected.serviceId) &&
              sameId(actual.service_revision_id, expected.serviceRevisionId) &&
              actual.quantity === expected.quantity &&
              actual.share === expected.share,
          ),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const allocation of revision.allocations) {
      const service = await this.getRevision(scope, allocation.serviceRevisionId)
      if (service === null || !sameId(service.entityId, allocation.serviceId))
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return revision
  }
  async getWorkloadBindingRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<ServiceWorkloadBindingRevision | null> {
    const result = await this.database.execute(
      sql`select * from service_workload_binding_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return result.rows[0] === undefined ? null : this.bindingRevision(result.rows[0], scope)
  }
  async listWorkloadBindingRevisions(
    scope: EnterpriseScope,
    bindingId: string,
    limit: number,
  ): Promise<readonly ServiceWorkloadBindingRevision[]> {
    this.limit(limit)
    const result = await this.database.execute(
      sql`select * from service_workload_binding_revisions where binding_id=${bindingId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by revision_no desc limit ${limit}`,
    )
    return Promise.all(result.rows.map((row) => this.bindingRevision(row, scope)))
  }
  async getWorkloadBindings(
    scope: EnterpriseScope,
    projectWorkloadId: string,
    scenarioRevisionId: string,
  ): Promise<readonly ServiceWorkloadBindingRevision[]> {
    const result = await this.database
      .execute(sql`select r.* from service_workload_bindings b join service_workload_binding_revisions r on r.id=b.current_revision_id and r.organization_id=b.organization_id and r.data_mode=b.data_mode and r.binding_id=b.id
      where b.organization_id=${scope.organizationId} and b.data_mode=${scope.dataMode} and b.project_workload_id=${projectWorkloadId} and b.scenario_revision_id=${scenarioRevisionId}`)
    return Promise.all(result.rows.map((row) => this.bindingRevision(row, scope)))
  }
}
