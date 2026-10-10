import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import type {
  OperatingRepository,
  OperatingExecutionReader,
} from '@/application/enterprise/ports/operating-repository'
import type { OperatingSourcePorts } from '@/application/enterprise/ports/operating-unit-of-work'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import {
  sameOperatingPeriod,
  summarizeOperatingRecord,
  type OperatingRecord,
  type OperatingIdentity,
  type OperatingModelRecord,
} from '@/domain/enterprise/operating-revisions'
import { applyDemandPolicy } from '@/domain/enterprise/demand-policy'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  operatingIdentitySchema,
  operatingRecordSchema,
} from '@/infrastructure/persistence/enterprise-operating-schema'
import type { PlatformDatabase } from './platform-database'
const iso = (v: unknown) => new Date(String(v)).toISOString()
const equal = (a: unknown, b: unknown) =>
  canonicalJson(operatingToJson(a)) === canonicalJson(operatingToJson(b))
export function computeOperatingRecordHash(record: OperatingRecord) {
  return createHash('sha256')
    .update(
      canonicalJson(
        operatingToJson(
          Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'payloadHash')),
        ),
      ),
    )
    .digest('hex')
}
/** sources와 db는 같은 transaction에 결합한다. 실제 실행 adapter가 없으면 actual 관측을 거부한다. */
export class DrizzleEnterpriseOperatingRepository implements OperatingRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly sources?: OperatingSourcePorts,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly executions: OperatingExecutionReader | null = null,
  ) {}
  private write() {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private source() {
    if (!this.sources) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return this.sources
  }
  async insert(value: OperatingIdentity) {
    this.write()
    const i = operatingIdentitySchema.parse(value)
    if (i.generation !== 0 || i.currentRevisionId !== null || i.archivedAt !== null)
      throw new PlatformError('VALIDATION_FAILED')
    if (!(await this.source().services.getById(i, i.serviceId)))
      throw new PlatformError('NOT_FOUND')
    await this.database.execute(
      sql`insert into enterprise_operating_records (id,organization_id,data_mode,kind,service_id,generation,created_at,updated_at,created_by) values (${i.id},${i.organizationId},${i.dataMode},${i.kind},${i.serviceId},0,${new Date(i.createdAt)},${new Date(i.updatedAt)},${i.createdBy})`,
    )
  }
  private identity(row: Record<string, unknown>): OperatingIdentity {
    return operatingIdentitySchema.parse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      kind: row.kind,
      serviceId: row.service_id,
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
      sql`select * from enterprise_operating_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return rows.rows[0] ? this.identity(rows.rows[0]) : null
  }
  private revision(row: Record<string, unknown>): OperatingRecord {
    const parsed = operatingRecordSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const r = parsed.data
    const expected = {
      id: r.id,
      entity_id: r.entityId,
      organization_id: r.organizationId,
      data_mode: r.dataMode,
      kind: r.kind,
      service_id: r.serviceId,
      service_revision_id: r.serviceRevisionId,
      operating_revision_id: r.kind === 'operating_model' ? null : r.operatingRevisionId,
      labor_dataset_revision_id: r.kind === 'operating_model' ? r.laborDatasetRevisionId : null,
      revision_no: r.revisionNo,
      parent_revision_id: r.parentRevisionId,
      schema_version: r.schemaVersion,
      payload_hash: r.payloadHash,
      created_by: r.createdBy,
    }
    if (
      Object.entries(expected).some(([key, value]) => row[key] !== value) ||
      iso(row.created_at) !== r.createdAt ||
      computeOperatingRecordHash(r) !== r.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return r
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    const rows = await this.database.execute(
      sql`select * from enterprise_operating_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    if (!rows.rows[0]) return null
    const record = this.revision(rows.rows[0])
    if (record.kind === 'redeployment_plan') {
      const saved = await this.database.execute(
        sql`select e.* from enterprise_redeployment_events e join enterprise_operating_revisions r on r.id=e.plan_revision_id where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode} and e.plan_id=${record.entityId} and r.revision_no<=${record.revisionNo}`,
      )
      if (saved.rows.length !== record.plan.events.length)
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const event of record.plan.events) {
        const binding = record.eventBindings.find((b) => b.eventId === event.id)!,
          row = saved.rows.find((row) => row.id === event.id)
        if (
          !row ||
          row.capacity_source_id !== event.capacitySourceId ||
          row.role_id !== event.roleId ||
          row.target_service_id !== event.targetServiceId ||
          row.target_service_revision_id !== binding.targetServiceRevisionId ||
          !Decimal.parse(String(row.minutes)).equals(Decimal.parse(event.minutes)) ||
          row.stage !== event.stage ||
          row.previous_event_id !== event.previousEventId ||
          row.claim_basis !== binding.claimBasis ||
          row.calculation_run_id !==
            (binding.execution?.kind === 'calculation_run'
              ? binding.execution.calculationRunId
              : null) ||
          row.operational_execution_revision_id !==
            (binding.execution?.kind === 'operational_execution'
              ? binding.execution.revisionId
              : null) ||
          row.labor_dataset_revision_id !== binding.laborDatasetRevisionId ||
          !equal(row.payload, { event, binding })
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    return record
  }
  async list(scope: EnterpriseScope, serviceId: string, limit: number) {
    this.limit(limit)
    const rows = await this.database.execute(
      sql`select * from enterprise_operating_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and service_id=${serviceId} order by updated_at desc,id limit ${limit}`,
    )
    return rows.rows.map((row) => this.identity(row))
  }
  async listRevisions(scope: EnterpriseScope, id: string, limit: number) {
    this.limit(limit)
    const rows = await this.database.execute(
      sql`select * from enterprise_operating_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and entity_id=${id} order by revision_no desc limit ${limit}`,
    )
    return rows.rows.map((row) => this.revision(row))
  }
  private limit(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('MALFORMED_REQUEST')
  }
  private async evidence(
    scope: EnterpriseScope,
    refs: readonly EnterpriseEvidenceRef[],
    target: string,
    purpose: 'read' | 'process',
  ) {
    const references: EnterpriseDataReference[] = []
    for (const ref of refs) {
      if (ref.scope === 'organization') assertSameEnterpriseScope(scope, ref)
      const context =
        ref.scope === 'public'
          ? { scope: 'public' as const }
          : { scope: 'organization' as const, ...scope }
      const b = await this.source().evidence.readFixedEvidenceBinding(
        context,
        ref.revisionId,
        ref.applicabilityRevisionId,
        target,
      )
      if (!b || b.evidence.provenance.sourceKind !== ref.dataType)
        throw new PlatformError('VALIDATION_FAILED')
      await this.source().evidence.requireCurrentRights(
        context,
        b.source.id,
        purpose === 'process'
          ? this.writable
            ? ['read', 'store', 'process']
            : ['read', 'process']
          : ['read'],
        this.now(),
      )
      references.push(
        ref.scope === 'public'
          ? { kind: 'public' }
          : {
              kind: 'organization',
              organizationId: scope.organizationId,
              dataKind:
                ref.dataType === 'labor_record' || ref.dataType === 'telemetry'
                  ? 'measurement'
                  : ref.dataType === 'organization_invoice'
                    ? 'billing'
                    : ref.dataType === 'commercial_contract'
                      ? 'commercial_contract'
                      : 'organization_reference',
            },
      )
    }
    return references
  }
  private async labor(
    scope: EnterpriseScope,
    id: string,
    serviceId: string,
    period: OperatingModelRecord['model']['period'],
    purpose: 'read' | 'process',
  ) {
    const value = await this.source().measurements.getDatasetRevision(scope, id)
    if (
      !value ||
      value.serviceId !== serviceId ||
      value.measurementKind !== 'labor' ||
      !sameOperatingPeriod(value.period, period) ||
      value.completeness.kind !== 'complete' ||
      !value.cohort.closed ||
      value.records.length === 0 ||
      value.records.some((r) => r.kind !== 'labor' || r.value.status !== 'known')
    )
      throw new PlatformError('VALIDATION_FAILED')
    const keys = value.records.map((r) => (r.kind === 'labor' ? r.economicEventId : ''))
    if (new Set(keys).size !== keys.length) throw new PlatformError('VALIDATION_FAILED')
    const batch = await this.source().measurements.getImport(scope, value.sourceImportId)
    if (!batch || batch.state !== 'confirmed') throw new PlatformError('VALIDATION_FAILED')
    await this.source().evidence.requireCurrentRights(
      { scope: 'organization', ...scope },
      batch.sourceRevisionId,
      purpose === 'process'
        ? this.writable
          ? ['read', 'store', 'process']
          : ['read', 'process']
        : ['read'],
      this.now(),
    )
    return value
  }
  async validateSources(
    input: OperatingRecord,
    purpose: 'read' | 'process' = this.writable ? 'process' : 'read',
  ): Promise<readonly EnterpriseDataReference[]> {
    const r = operatingRecordSchema.parse(input),
      s = this.source(),
      service = await s.services.getRevision(r, r.serviceRevisionId)
    if (!service || service.entityId !== r.serviceId) throw new PlatformError('NOT_FOUND')
    const period =
      r.kind === 'operating_model'
        ? r.model.period
        : r.kind === 'demand_policy'
          ? r.policy.period
          : r.plan.period
    if (
      Date.parse(period.start) < Date.parse(service.effectivePeriod.start) ||
      Date.parse(period.end) > Date.parse(service.effectivePeriod.end) ||
      period.timeZone !== service.effectivePeriod.timeZone
    )
      throw new PlatformError('VALIDATION_FAILED')
    const refs = await this.evidence(r, r.evidenceRefs, r.serviceRevisionId, purpose)
    if (r.kind === 'operating_model') {
      if (r.laborDatasetRevisionId) {
        const d = await this.labor(r, r.laborDatasetRevisionId, r.serviceId, period, purpose)
        if (
          d.populationId !== r.model.populationId ||
          d.records.some(
            (row) =>
              row.kind === 'labor' && !r.model.capacities.some((c) => c.roleId === row.roleId),
          )
        )
          throw new PlatformError('VALIDATION_FAILED')
        refs.push({
          kind: 'organization',
          organizationId: r.organizationId,
          dataKind: 'measurement',
        })
      }
      return refs
    }
    const o = await this.getRevision(r, r.operatingRevisionId)
    if (
      !o ||
      o.kind !== 'operating_model' ||
      o.serviceId !== r.serviceId ||
      o.serviceRevisionId !== r.serviceRevisionId
    )
      throw new PlatformError('VALIDATION_FAILED')
    refs.push(...(await this.validateSources(o, purpose)))
    if (r.kind === 'demand_policy') {
      applyDemandPolicy(r, o.assisted.demand, r.policy)
      return refs
    }
    if (!sameOperatingPeriod(o.model.period, period)) throw new PlatformError('VALIDATION_FAILED')
    let total = Decimal.ZERO
    for (const source of r.plan.sources) {
      const cap = o.model.capacities.find(
          (c) => c.capacitySourceId === source.capacitySourceId && c.roleId === source.roleId,
        ),
        q = Decimal.parse(source.availableMinutes)
      if (
        !cap ||
        q.compare(Decimal.ZERO) < 0 ||
        q.compare(Decimal.parse(cap.availableMinutes)) > 0 ||
        source.evidenceState !== (o.laborDatasetRevisionId ? 'observed' : 'planned')
      )
        throw new PlatformError('VALIDATION_FAILED')
      total = total.plus(q)
    }
    if (total.compare(summarizeOperatingRecord(o).availableRedeploymentMinutes) > 0)
      throw new PlatformError('VALIDATION_FAILED')
    for (const e of r.plan.events) {
      const b = r.eventBindings.find((b) => b.eventId === e.id)!,
        target = await s.services.getRevision(r, b.targetServiceRevisionId)
      if (
        !target ||
        target.entityId !== e.targetServiceId ||
        Date.parse(period.start) < Date.parse(target.effectivePeriod.start) ||
        Date.parse(period.end) > Date.parse(target.effectivePeriod.end) ||
        period.timeZone !== target.effectivePeriod.timeZone
      )
        throw new PlatformError('VALIDATION_FAILED')
      if (b.evidenceRef)
        refs.push(...(await this.evidence(r, [b.evidenceRef], o.serviceRevisionId, purpose)))
      if (e.stage !== 'observed' && b.claimBasis === 'actual')
        throw new PlatformError('VALIDATION_FAILED')
      if (b.execution?.kind === 'calculation_run') {
        if (!b.execution.classificationBindingRevisionIds?.length)
          throw new PlatformError('VALIDATION_REQUIRED')
        const f = await s.fixedReferences.readCalculationRun(r, b.execution)
        if (
          f.classification.status !== 'classified' ||
          f.classification.dataMode !== r.dataMode ||
          !f.classification.syntheticDependency ||
          b.claimBasis !== 'synthetic'
        )
          throw new PlatformError('VALIDATION_FAILED')
        for (const id of f.classification.reviewedBindingRevisionIds) {
          const binding = await s.services.getWorkloadBindingRevision(r, id)
          if (
            !binding ||
            !sameOperatingPeriod(binding.sourceQuantity.period, period) ||
            !binding.allocations.some(
              (a) =>
                a.serviceId === e.targetServiceId &&
                a.serviceRevisionId === b.targetServiceRevisionId,
            )
          )
            throw new PlatformError('VALIDATION_FAILED')
        }
        refs.push(...f.dataReferences)
      }
      if (b.laborDatasetRevisionId) {
        const d = await this.labor(r, b.laborDatasetRevisionId, e.targetServiceId, period, purpose)
        refs.push({
          kind: 'organization',
          organizationId: r.organizationId,
          dataKind: 'measurement',
        })
        const minutes = d.records.reduce(
          (sum, row) =>
            row.kind === 'labor' &&
            row.roleId === e.roleId &&
            row.phase === 'alternative' &&
            row.value.status === 'known'
              ? sum.plus(
                  Decimal.parse(row.value.quantity).times(
                    row.value.unit === 'person_hour' ? Decimal.parse('60') : Decimal.ONE,
                  ),
                )
              : sum,
          Decimal.ZERO,
        )
        if (minutes.compare(Decimal.parse(e.minutes)) < 0)
          throw new PlatformError('VALIDATION_FAILED')
        if (b.claimBasis === 'actual') {
          const source = o.laborDatasetRevisionId
            ? await this.labor(r, o.laborDatasetRevisionId, o.serviceId, period, purpose)
            : null
          if (
            !source ||
            source.datumBasis !== 'observed' ||
            source.provenance.syntheticDependency ||
            d.datumBasis !== 'observed' ||
            d.provenance.syntheticDependency ||
            d.provenance.sourceKind !== 'labor_record' ||
            b.execution?.kind !== 'operational_execution' ||
            !this.executions
          )
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          const sourceRoleMinutes = (phase: 'baseline' | 'alternative') =>
            source.records.reduce(
              (sum, row) =>
                row.kind === 'labor' &&
                row.roleId === e.roleId &&
                row.phase === phase &&
                row.value.status === 'known'
                  ? sum.plus(
                      Decimal.parse(row.value.quantity).times(
                        row.value.unit === 'person_hour' ? Decimal.parse('60') : Decimal.ONE,
                      ),
                    )
                  : sum,
              Decimal.ZERO,
            )
          const sourceSavings = sourceRoleMinutes('baseline').minus(
            sourceRoleMinutes('alternative'),
          )
          const planSource = r.plan.sources.find(
            (source) => source.capacitySourceId === e.capacitySourceId,
          )!
          if (
            source.provenance.sourceKind !== 'labor_record' ||
            sourceSavings.compare(Decimal.parse(planSource.availableMinutes)) < 0
          )
            throw new PlatformError('VALIDATION_FAILED')
          const proof = await this.executions.readExecution(r, b.execution.revisionId)
          if (
            !proof ||
            proof.revisionId !== b.execution.revisionId ||
            proof.serviceId !== e.targetServiceId ||
            proof.serviceRevisionId !== b.targetServiceRevisionId ||
            !sameOperatingPeriod(proof.period, period) ||
            proof.capacitySourceId !== e.capacitySourceId ||
            proof.roleId !== e.roleId ||
            proof.minutes !== e.minutes ||
            proof.laborDatasetRevisionId !== d.id ||
            proof.datumBasis !== 'observed' ||
            proof.syntheticDependency !== false ||
            proof.sourceLaborDatasetRevisionId !== source.id ||
            Decimal.parse(proof.sourceAvailableMinutes).compare(Decimal.parse(e.minutes)) < 0 ||
            Decimal.parse(proof.sourceAvailableMinutes).compare(sourceSavings) > 0
          )
            throw new PlatformError('VALIDATION_FAILED')
          refs.push(...proof.dataReferences)
        } else if (d.datumBasis !== 'assumed' || !d.provenance.syntheticDependency)
          throw new PlatformError('VALIDATION_FAILED')
      }
      if (b.execution?.kind === 'operational_execution' && b.claimBasis !== 'actual')
        throw new PlatformError('VALIDATION_FAILED')
    }
    return refs
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: {
      revision: OperatingRecord
      expectedRevisionId: string | null
      expectedGeneration: number
    },
  ) {
    this.write()
    const r = operatingRecordSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, r)
    // 같은 조직의 원천 용량 예약을 직렬화하여 계획 간 phantom을 막는다.
    await this.database.execute(
      sql`select id from organizations where id=${scope.organizationId} for update`,
    )
    // 단순 lock 뒤에도 repeatable-read snapshot은 유지된다. 의미값을 유지하는 행 버전
    // guard로 오래된 경쟁 writer를 40001 재시도로 돌려 원천 예약 phantom을 차단한다.
    await this.database.execute(
      sql`update enterprise_operating_records set generation=generation where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and kind='operating_model'`,
    )
    const rows = await this.database.execute(
        sql`select * from enterprise_operating_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${r.entityId} for update`,
      ),
      row = rows.rows[0]
    if (!row) throw new PlatformError('NOT_FOUND')
    if (
      row.current_revision_id !== input.expectedRevisionId ||
      row.generation !== input.expectedGeneration
    )
      return false
    if (
      row.kind !== r.kind ||
      row.service_id !== r.serviceId ||
      row.archived_at !== null ||
      r.revisionNo !== input.expectedGeneration + 1 ||
      r.parentRevisionId !== input.expectedRevisionId ||
      Date.parse(r.createdAt) < Date.parse(iso(row.updated_at)) ||
      computeOperatingRecordHash(r) !== r.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.validateSources(r)
    const previous = input.expectedRevisionId
      ? await this.getRevision(scope, input.expectedRevisionId)
      : null
    if (
      previous &&
      (previous.serviceRevisionId !== r.serviceRevisionId ||
        (previous.kind !== 'operating_model' &&
          r.kind !== 'operating_model' &&
          previous.operatingRevisionId !== r.operatingRevisionId))
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (r.kind === 'redeployment_plan') {
      if (
        previous?.kind === 'redeployment_plan' &&
        (!equal(previous.plan.sources, r.plan.sources) ||
          !equal(previous.plan.events, r.plan.events.slice(0, previous.plan.events.length)) ||
          !equal(previous.eventBindings, r.eventBindings.slice(0, previous.eventBindings.length)) ||
          r.plan.events.length !== previous.plan.events.length + 1)
      )
        throw new PlatformError('VALIDATION_FAILED')
      const others = await this.database.execute(
        sql`select r.* from enterprise_operating_revisions r join enterprise_operating_records h on h.current_revision_id=r.id where h.organization_id=${scope.organizationId} and h.data_mode=${scope.dataMode} and h.kind='redeployment_plan' and h.id<>${r.entityId}`,
      )
      const o = await this.getRevision(scope, r.operatingRevisionId)
      if (!o || o.kind !== 'operating_model') throw new PlatformError('INTEGRITY_VIOLATION')
      let reserved = r.plan.sources.reduce(
        (sum, s) => sum.plus(Decimal.parse(s.availableMinutes)),
        Decimal.ZERO,
      )
      const totals = new Map(
        r.plan.sources.map((s) => [s.capacitySourceId, Decimal.parse(s.availableMinutes)]),
      )
      for (const row of others.rows) {
        const other = this.revision(row)
        if (
          other.kind !== 'redeployment_plan' ||
          Date.parse(other.plan.period.end) <= Date.parse(r.plan.period.start) ||
          Date.parse(r.plan.period.end) <= Date.parse(other.plan.period.start)
        )
          continue
        for (const source of other.plan.sources) {
          const current = r.plan.sources.find((s) => s.capacitySourceId === source.capacitySourceId)
          if (current) {
            const cap = o.model.capacities.find(
                (c) => c.capacitySourceId === source.capacitySourceId,
              )!,
              q = totals.get(source.capacitySourceId)!.plus(Decimal.parse(source.availableMinutes))
            totals.set(source.capacitySourceId, q)
            if (
              current.roleId !== source.roleId ||
              q.compare(Decimal.parse(cap.availableMinutes)) > 0
            )
              throw new PlatformError('VALIDATION_FAILED')
          }
        }
        if (other.serviceId === r.serviceId)
          reserved = reserved.plus(
            other.plan.sources.reduce(
              (sum, s) => sum.plus(Decimal.parse(s.availableMinutes)),
              Decimal.ZERO,
            ),
          )
      }
      if (reserved.compare(summarizeOperatingRecord(o).availableRedeploymentMinutes) > 0)
        throw new PlatformError('VALIDATION_FAILED')
    }
    await this.database.execute(
      sql`insert into enterprise_operating_revisions (id,organization_id,data_mode,entity_id,kind,service_id,service_revision_id,operating_revision_id,labor_dataset_revision_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at) values (${r.id},${scope.organizationId},${scope.dataMode},${r.entityId},${r.kind},${r.serviceId},${r.serviceRevisionId},${r.kind === 'operating_model' ? null : r.operatingRevisionId},${r.kind === 'operating_model' ? r.laborDatasetRevisionId : null},${r.revisionNo},${r.parentRevisionId},${r.schemaVersion},${r.payloadHash},${JSON.stringify(operatingToJson(r))}::jsonb,${r.createdBy},${new Date(r.createdAt)})`,
    )
    if (r.kind === 'redeployment_plan')
      for (const e of r.plan.events.slice(
        previous?.kind === 'redeployment_plan' ? previous.plan.events.length : 0,
      )) {
        const b = r.eventBindings.find((b) => b.eventId === e.id)!
        await this.database.execute(
          sql`insert into enterprise_redeployment_events (id,organization_id,data_mode,plan_id,plan_revision_id,capacity_source_id,role_id,target_service_id,target_service_revision_id,minutes,stage,previous_event_id,calculation_run_id,operational_execution_revision_id,labor_dataset_revision_id,claim_basis,payload) values (${e.id},${r.organizationId},${r.dataMode},${r.entityId},${r.id},${e.capacitySourceId},${e.roleId},${e.targetServiceId},${b.targetServiceRevisionId},${e.minutes}::numeric,${e.stage},${e.previousEventId},${b.execution?.kind === 'calculation_run' ? b.execution.calculationRunId : null},${b.execution?.kind === 'operational_execution' ? b.execution.revisionId : null},${b.laborDatasetRevisionId},${b.claimBasis},${JSON.stringify(operatingToJson({ event: e, binding: b }))}::jsonb)`,
        )
      }
    await this.database.execute(
      sql`update enterprise_operating_records set current_revision_id=${r.id},generation=${r.revisionNo},updated_at=${new Date(r.createdAt)} where id=${r.entityId}`,
    )
    return true
  }
}
