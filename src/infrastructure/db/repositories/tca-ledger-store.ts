import { DrizzleProviderInputReader } from './provider-input-reader'
import { DrizzleLegacyServiceMappingReader } from './tca-legacy-service-mapping-reader'
import { readLegacyServiceAllocation } from '@/domain/tca/legacy-service-allocation'
import { DrizzleLegacyPlanProjectionRepository } from './legacy-plan-projection-repository'
import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { sql } from 'drizzle-orm'
import type {
  CostLedgerIdentity,
  CostLedgerRepository,
} from '@/application/tca/ports/cost-ledger-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { knownLineAmount, type CostLineRevision } from '@/domain/tca/cost-line'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { costInclusionGraph } from '@/domain/tca/inclusion-graph'
import {
  costBoundaryRevisionSchema,
  costLineRevisionSchema,
  costLedgerRevisionSchema,
  costLedgerIdentitySchema,
  computeTcaRevisionHash,
  parseTcaRevision,
  toTcaRevisionPayload,
  type TcaRevision,
} from '@/infrastructure/persistence/tca-ledger-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { readTcaEvidenceBindings, type TcaFixedEvidence } from '@/application/tca/fixed-evidence'
import { readFixedTcaFxReference } from './tca-fixed-fx-reference'
import { readFixedTcaPriceReference } from './tca-fixed-price-reference'
import { projectPublicPriceLine } from '@/application/tca/public-price-source'
import type { SupportChargeRepository } from '@/application/tca/ports/support-charge-repository'
import { supportChargeSourceId } from '@/domain/tca/support-charge-revision'
import { readFixedChargeConversion, validateFixedUnitCharge } from './tca-unit-charge-binding'
import { DrizzleSharedResourceAllocationReader } from './tca-shared-resource-allocation-reader'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DrizzleTcaDecisionFactInputReader } from './tca-decision-fact-input-reader'
import { DrizzleTcaDecisionModelInputReader } from './tca-decision-model-input-reader'
import { DrizzleTcaPublicElectricityInputReader } from './tca-public-electricity-input-reader'

type Row = Record<string, unknown>
const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const nullable = (a: unknown, b: unknown) => (a === null || b === null ? a === b : same(a, b))
const fixedFactProofKey = (boundary: CostBoundaryRevision, line: CostLineRevision) =>
  canonicalJson([toTcaRevisionPayload(boundary), toTcaRevisionPayload(line)])

const time = (a: unknown) => new Date(a as string | Date).getTime()

/** 현재 권한은 서버 유스케이스가 검사한다. 저장소는 고정 자료의 정합성과 트랜잭션을 검사한다. */
export class DrizzleCostLedgerStore implements CostLedgerRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
    private supportProofs: Pick<SupportChargeRepository, 'findByOutputLine'> | null = null,
  ) {}
  private projectionProofs: DrizzleLegacyPlanProjectionRepository | null = null
  private async supportReference(line: CostLineRevision): Promise<void> {
    let id: string | null
    try {
      id = supportChargeSourceId(line.tags)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (id === null) return
    if (!this.supportProofs) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const proof = await this.supportProofs.findByOutputLine(line, line.id)
    if (
      !proof ||
      !same(proof.id, id) ||
      !same(proof.boundary.id, line.boundaryRevisionId) ||
      proof.outputLine.hash !== line.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private write() {
    if (!this.inWriteTransaction)
      throw new Error('비용 원장 쓰기는 쓰기 트랜잭션에서만 사용할 수 있습니다.')
  }
  private hash(value: TcaRevision) {
    if (computeTcaRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private verified(row: Row, value: TcaRevision) {
    this.hash(value)
    if (
      !same(row.id, value.id) ||
      !same(row.entity_id, value.entityId) ||
      !same(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      row.revision_no !== value.revisionNo ||
      !nullable(row.parent_revision_id, value.parentRevisionId) ||
      row.schema_version !== value.schemaVersion ||
      row.payload_hash !== value.payloadHash ||
      !same(row.created_by, value.createdBy) ||
      time(row.created_at) !== Date.parse(value.createdAt) ||
      canonicalJson(row.payload) !== canonicalJson(toTcaRevisionPayload(value))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async sharedBoundary(value: CostBoundaryRevision, writing: boolean) {
    if (value.allocationPolicyRevisionId === null) return
    try {
      await new DrizzleSharedResourceAllocationReader(this.database).validateBoundary(value)
    } catch (error) {
      if (writing) throw error
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  private unsupportedLine(value: CostLineRevision, writing: boolean) {
    if (
      (value.origin === 'engine_projection' &&
        value.sourceProjection === undefined &&
        value.sourceDecisionModel === undefined) ||
      (value.origin !== 'manual_assumption' &&
        value.evidence.length === 0 &&
        value.sourceProjection === undefined &&
        value.sourceDecisionFact === undefined &&
        value.sourceDecisionModel === undefined)
    )
      throw new PlatformError(
        writing ? 'UNSUPPORTED_SCHEMA_VERSION' : 'INTEGRITY_VIOLATION',
        '환산·공유 자원·엔진 투영은 고정 검증 정책이 필요하며 원천 기반 비용행에는 근거가 필요합니다.',
      )
  }
  readFxReference(scope: EnterpriseScope, revisionId: string) {
    return readFixedTcaFxReference(this.database, scope, revisionId)
  }
  readPriceReference(scope: EnterpriseScope, revisionId: string) {
    return readFixedTcaPriceReference(this.database, scope, revisionId)
  }
  readChargeConversion(
    boundary: CostBoundaryRevision,
    ref: import('@/domain/enterprise/context').EnterpriseEvidenceRef,
    at: string,
  ) {
    return readFixedChargeConversion(
      new DrizzleEnterpriseEvidenceRepository(this.database, this.inWriteTransaction),
      boundary,
      ref,
      at,
    )
  }
  private async fxLineReference(
    value: CostLineRevision,
    boundary: CostBoundaryRevision,
    bindings: readonly TcaFixedEvidence[],
    writing: boolean,
  ): Promise<void> {
    const failure = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    const known = knownLineAmount(value.originalAmount)
    if (value.fx === null) {
      if (known !== undefined && known.currency !== boundary.reportingCurrency) throw failure()
      return
    }
    if (!same(value.fx.revisionId, boundary.fxPolicyRevisionId)) throw failure()
    const fx = await this.readFxReference(value, value.fx.revisionId)
    if (
      fx === null ||
      value.fx.fromCurrency !== fx.from ||
      value.fx.toCurrency !== fx.to ||
      value.fx.rate !== fx.rate ||
      fx.to !== boundary.reportingCurrency ||
      (known !== undefined &&
        (known.currency !== fx.from || known.currency === boundary.reportingCurrency))
    )
      throw failure()
    if (
      fx.scope === 'organization' &&
      !bindings.some(
        ({ binding }) =>
          binding.evidence.context.scope === 'organization' &&
          same(binding.evidence.referenceRevisionId, fx.revisionId),
      )
    )
      throw new PlatformError(
        writing ? 'UNSUPPORTED_SCHEMA_VERSION' : 'INTEGRITY_VIOLATION',
        '구형 조직 환율은 같은 모드의 고정 근거로 분류해야 합니다.',
      )
  }
  private async evidenceReferences(
    value: CostLineRevision,
    boundary: CostBoundaryRevision,
    writing: boolean,
    at = value.createdAt,
    fixedFactProof?: ReadonlySet<string>,
  ) {
    if (writing || !fixedFactProof?.has(fixedFactProofKey(boundary, value)))
      await this.validateDecisionFactInputs(boundary, [value])
    await new DrizzleTcaDecisionModelInputReader(this.database).validate(boundary, [value])
    await new DrizzleTcaPublicElectricityInputReader(this.database).validate(boundary, [value])
    await new DrizzleProviderInputReader(this.database).validateLines(
      boundary,
      [value],
      writing ? 'process' : 'integrity',
      at,
    )
    if (
      value.scope.kind === 'shared_pool' ||
      value.tags.some((tag) => tag.startsWith('shared-resource-allocation/'))
    ) {
      await new DrizzleSharedResourceAllocationReader(this.database).verifyLine(
        boundary,
        value,
        new NodeSha256Hasher(),
      )
    }
    if (value.sourceProjection !== undefined) {
      const repository = (this.projectionProofs ??= new DrizzleLegacyPlanProjectionRepository(
        this.database,
      ))
      const projection = await repository.getById(value, value.sourceProjection.projectionId)
      const row = projection?.rows.find((r) => r.rowKey === value.sourceProjection!.rowKey)
      const fail = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
      const servicePin = readLegacyServiceAllocation(value.tags)
      const serviceMapping =
        boundary.target.type === 'service' && servicePin && projection && row
          ? await new DrizzleLegacyServiceMappingReader(this.database).fixed(
              boundary,
              value,
              projection,
              row,
              writing ? 'process' : 'integrity',
              at,
            )
          : null
      const boundaryWorkloads =
        boundary.target.type === 'project' ? boundary.target.workloadIds : []
      if (
        !projection ||
        !row ||
        (boundary.target.type === 'project'
          ? !!servicePin ||
            !same(boundary.target.projectId, projection.projectId) ||
            row.projectWorkloadIds.some((id) => !boundaryWorkloads.some((w) => same(w, id)))
          : !serviceMapping) ||
        value.economicEventId !== row.economicEventId ||
        value.sourceLineKey !== 'legacy:' + row.rowKey ||
        value.categoryId !== row.categoryId ||
        value.legacyComponent !== row.legacyComponent ||
        canonicalJson(toTcaRevisionPayload(value).originalAmount) !==
          canonicalJson(
            JSON.parse(
              JSON.stringify(serviceMapping ? serviceMapping.originalAmount : row.calculation.cost),
            ),
          ) ||
        canonicalJson(value.servicePeriod) !== canonicalJson(row.servicePeriod) ||
        value.cashDate !== row.cashDate ||
        value.quantity !== null ||
        value.rate !== null ||
        value.rateUnitQuantity !== null ||
        value.recurrence !== row.recurrence ||
        value.recognitionPolicy !== 'as_reported' ||
        value.inclusion !== 'separate' ||
        Date.parse(projection.createdAt) > Date.parse(value.createdAt)
      )
        throw fail()
      if (
        row.source.part === 'direct'
          ? value.scope.kind !== 'direct_workload' ||
            row.projectWorkloadIds.length !== 1 ||
            !same(value.scope.projectWorkloadId, row.projectWorkloadIds[0]!)
          : value.scope.kind !== 'unallocated'
      )
        throw fail()
      if (writing) await repository.requireCurrentProcessing(projection, value.createdBy)
    }
    const evidence = new DrizzleEnterpriseEvidenceRepository(this.database, this.inWriteTransaction)
    const bindings = await readTcaEvidenceBindings(evidence, boundary, [value])
    validateFixedUnitCharge(value, bindings, writing)
    if (value.origin === 'public_rate_estimate') {
      const failure = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
      const binding = bindings.length === 1 ? bindings[0]!.binding : null
      if (
        !binding ||
        binding.source.sourceKind !== 'official_price' ||
        binding.evidence.referenceRevisionId === null ||
        binding.capture.storage.kind !== 'catalog' ||
        value.quantity === null ||
        value.scope.kind === 'shared_pool'
      )
        throw failure()
      const fixed = await this.readPriceReference(value, binding.evidence.referenceRevisionId)
      if (
        !fixed ||
        !fixed.price.evidenceIds.includes(binding.capture.storage.evidenceId) ||
        Date.parse(fixed.createdAt) > Date.parse(value.createdAt)
      )
        throw failure()
      const projected = projectPublicPriceLine(fixed.price, {
        evidence: value.evidence[0]!,
        quantity: value.quantity.value,
        servicePeriod: value.servicePeriod,
        cashDate: value.cashDate,
        recognitionPolicy: value.recognitionPolicy,
        ownerRole: value.ownerRole,
        scope: value.scope,
        taxRecoverable: value.taxRecoverable,
      })
      const exact = [
        'sourceLineKey',
        'categoryId',
        'legacyComponent',
        'originalAmount',
        'quantity',
        'rate',
        'rateUnitQuantity',
        'origin',
        'provenance',
        'evidenceLevel',
        'inclusion',
        'chargeType',
        'recurrence',
        'tags',
        'assumptions',
      ] as const
      if (
        value.includedInLineId !== null ||
        exact.some((key) => canonicalJson(value[key]) !== canonicalJson(projected[key]))
      )
        throw failure()
    }
    await this.fxLineReference(value, boundary, bindings, writing)
    if (writing)
      for (const { binding } of bindings)
        await evidence.requireCurrentRights(
          binding.source.context,
          binding.source.id,
          ['read', 'process', 'internal_report'],
          at,
        )
  }
  validateProviderInputs(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ) {
    return new DrizzleProviderInputReader(this.database).validateLines(boundary, lines, purpose, at)
  }
  validateDecisionFactInputs(boundary: CostBoundaryRevision, lines: readonly CostLineRevision[]) {
    return new DrizzleTcaDecisionFactInputReader(this.database).validate(boundary, lines)
  }
  async validateLegacyServiceMappings(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ) {
    return new DrizzleLegacyServiceMappingReader(this.database).validate(
      boundary,
      lines,
      purpose,
      at,
    )
  }
  private async parent(
    table: 'tca_boundary_revisions' | 'tca_cost_line_revisions',
    value: EnterpriseRevision & EnterpriseScope,
  ) {
    if (value.parentRevisionId === null) return
    const result = await this.database.execute(
      sql`select revision_no,created_at from ${sql.identifier(table)} where id=${value.parentRevisionId} and entity_id=${value.entityId} and organization_id=${value.organizationId} and data_mode=${value.dataMode}`,
    )
    const prior = result.rows[0]
    if (
      prior === undefined ||
      prior.revision_no !== value.revisionNo - 1 ||
      time(prior.created_at) > Date.parse(value.createdAt)
    )
      throw new PlatformError('VALIDATION_FAILED')
  }
  async insertLedger(ledger: CostLedgerIdentity): Promise<void> {
    this.write()
    const value = costLedgerIdentitySchema.parse(ledger)
    if (value.generation !== 0 || value.currentRevisionId !== null)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into tca_ledgers(id,organization_id,data_mode,current_revision_id,generation,created_by,created_at,updated_at) values(${value.id},${value.organizationId},${value.dataMode},null,0,${value.createdBy},${new Date(value.createdAt)},${new Date(value.updatedAt)})`,
    )
  }
  async getLedger(scope: EnterpriseScope, ledgerId: string): Promise<CostLedgerIdentity | null> {
    const result = await this.database.execute(
        sql`select * from tca_ledgers where id=${ledgerId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      ),
      row = result.rows[0]
    if (row === undefined) return null
    const parsed = costLedgerIdentitySchema.safeParse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: new Date(row.created_at as Date).toISOString(),
      updatedAt: new Date(row.updated_at as Date).toISOString(),
      createdBy: row.created_by,
    })
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    if (parsed.data.currentRevisionId !== null) {
      const head = await this.database.execute(
        sql`select entity_id,revision_no from tca_ledger_revisions where id=${parsed.data.currentRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
      if (
        !same(head.rows[0]?.entity_id, ledgerId) ||
        head.rows[0]?.revision_no !== parsed.data.generation
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return parsed.data
  }
  private async boundaryReferences(value: CostBoundaryRevision, writing: boolean) {
    await this.sharedBoundary(value, writing)
    const failure = () => new PlatformError(writing ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION')
    if (value.fxPolicyRevisionId !== null) {
      const fx = await this.readFxReference(value, value.fxPolicyRevisionId)
      if (fx === null) throw failure()
      if (fx.scope === 'organization')
        throw new PlatformError(
          writing ? 'UNSUPPORTED_SCHEMA_VERSION' : 'INTEGRITY_VIOLATION',
          '조직 환율은 자료 모드를 고정하는 분류 연결이 필요합니다.',
        )
      if (
        fx.to !== value.reportingCurrency ||
        Date.parse(fx.createdAt) > Date.parse(value.createdAt) ||
        Date.parse(`${fx.asOf}T00:00:00Z`) > Date.parse(value.createdAt)
      )
        throw new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    }
    if (value.target.type === 'service') {
      const service = await new DrizzleBusinessServiceRepository(this.database).getRevision(
        value,
        value.target.serviceRevisionId,
      )
      if (service === null || !same(service.entityId, value.target.serviceId)) throw failure()
    } else {
      const project = await this.database.execute(
        sql`select id from projects where id=${value.target.projectId} and organization_id=${value.organizationId}`,
      )
      if (project.rows.length !== 1) throw failure()
      if (writing)
        for (const id of value.target.workloadIds) {
          const found = await this.database.execute(
            sql`select id from project_workloads where id=${id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} and project_id=${value.target.projectId}`,
          )
          if (found.rows.length !== 1) throw failure()
        }
      else {
        const links = await this.database.execute(
          sql`select project_workload_id,position from tca_boundary_workloads where boundary_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} and project_id=${value.target.projectId} order by position`,
        )
        if (
          links.rows.length !== value.target.workloadIds.length ||
          links.rows.some(
            (row, index) =>
              row.position !== index ||
              !same(
                row.project_workload_id,
                value.target.type === 'project' ? value.target.workloadIds[index] : undefined,
              ),
          )
        )
          throw failure()
      }
    }
  }
  async insertBoundaryRevision(revision: CostBoundaryRevision): Promise<void> {
    this.write()
    const value = parseTcaRevision(revision, costBoundaryRevisionSchema)
    this.hash(value)
    await this.boundaryReferences(value, true)
    await this.parent('tca_boundary_revisions', value)
    const target = value.target
    await this.database.execute(
      sql`insert into tca_boundary_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,target_type,project_id,service_id,service_revision_id,period_start,period_end,time_zone,reporting_currency,recognition_basis,tax_policy,fx_policy_revision_id,allocation_policy_revision_id) values(${value.id},${value.organizationId},${value.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${JSON.stringify(toTcaRevisionPayload(value))}::jsonb,${value.createdBy},${new Date(value.createdAt)},${target.type},${target.type === 'project' ? target.projectId : null},${target.type === 'service' ? target.serviceId : null},${target.type === 'service' ? target.serviceRevisionId : null},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.reportingCurrency},${value.recognitionBasis},${value.taxPolicy},${value.fxPolicyRevisionId},${value.allocationPolicyRevisionId})`,
    )
    if (target.type === 'project')
      for (const [position, id] of target.workloadIds.entries())
        await this.database.execute(
          sql`insert into tca_boundary_workloads(organization_id,data_mode,boundary_revision_id,project_id,project_workload_id,position) values(${value.organizationId},${value.dataMode},${value.id},${target.projectId},${id},${position})`,
        )
  }
  async getBoundaryRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CostBoundaryRevision | null> {
    const result = await this.database.execute(
        sql`select * from tca_boundary_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      ),
      row = result.rows[0]
    if (row === undefined) return null
    const parsed = costBoundaryRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    this.verified(row, value)
    if (
      row.target_type !== value.target.type ||
      !nullable(row.project_id, value.target.type === 'project' ? value.target.projectId : null) ||
      !nullable(row.service_id, value.target.type === 'service' ? value.target.serviceId : null) ||
      !nullable(
        row.service_revision_id,
        value.target.type === 'service' ? value.target.serviceRevisionId : null,
      ) ||
      time(row.period_start) !== Date.parse(value.period.start) ||
      time(row.period_end) !== Date.parse(value.period.end) ||
      row.time_zone !== value.period.timeZone ||
      row.reporting_currency !== value.reportingCurrency ||
      row.recognition_basis !== value.recognitionBasis ||
      row.tax_policy !== value.taxPolicy ||
      !nullable(row.fx_policy_revision_id, value.fxPolicyRevisionId) ||
      !nullable(row.allocation_policy_revision_id, value.allocationPolicyRevisionId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.boundaryReferences(value, false)
    return value
  }
  async insertCostLineRevision(revision: CostLineRevision): Promise<void> {
    this.write()
    const value = parseTcaRevision(revision, costLineRevisionSchema)
    this.hash(value)
    this.unsupportedLine(value, true)
    await this.parent('tca_cost_line_revisions', value)
    const boundary = await this.getBoundaryRevision(value, value.boundaryRevisionId)
    if (boundary === null) throw new PlatformError('NOT_FOUND')
    await this.evidenceReferences(value, boundary, true)
    let projectId: string | null = null
    if (value.scope.kind === 'direct_workload') {
      const source = await this.database.execute(
        sql`select project_id from project_workloads where id=${value.scope.projectWorkloadId} and organization_id=${value.organizationId} and data_mode=${value.dataMode}`,
      )
      if (source.rows.length !== 1) throw new PlatformError('NOT_FOUND')
      projectId = String(source.rows[0]!.project_id)
      if (
        boundary.target.type === 'project' &&
        (!same(projectId, boundary.target.projectId) ||
          (boundary.target.workloadIds.length > 0 &&
            !boundary.target.workloadIds.some((id) =>
              same(
                id,
                value.scope.kind === 'direct_workload' ? value.scope.projectWorkloadId : null,
              ),
            )))
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    const known = knownLineAmount(value.originalAmount)
    await this.database.execute(
      sql`insert into tca_cost_line_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency,projection_id,projection_row_key) values(${value.id},${value.organizationId},${value.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${JSON.stringify(toTcaRevisionPayload(value))}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.boundaryRevisionId},${value.economicEventId},${value.sourceLineKey},${value.categoryId},${value.inclusion},${value.includedInLineId},${value.originalAmount.status},${known?.amount.toString() ?? null},${known?.currency ?? null},${value.sourceProjection?.projectionId ?? null},${value.sourceProjection?.rowKey ?? null})`,
    )
    if (value.scope.kind === 'direct_workload')
      await this.database.execute(
        sql`insert into tca_cost_line_workloads(organization_id,data_mode,boundary_revision_id,line_revision_id,project_id,project_workload_id) values(${value.organizationId},${value.dataMode},${value.boundaryRevisionId},${value.id},${projectId},${value.scope.projectWorkloadId})`,
      )
    await this.supportReference(value)
  }
  private line(row: Row): CostLineRevision {
    const parsed = costLineRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    this.verified(row, value)
    this.unsupportedLine(value, false)
    const known = knownLineAmount(value.originalAmount)
    if (
      !same(row.boundary_revision_id, value.boundaryRevisionId) ||
      !same(row.economic_event_id, value.economicEventId) ||
      row.source_line_key !== value.sourceLineKey ||
      row.category_id !== value.categoryId ||
      row.inclusion !== value.inclusion ||
      !nullable(row.included_in_line_id, value.includedInLineId) ||
      row.amount_state !== value.originalAmount.status ||
      row.original_amount !== (known?.amount.toString() ?? null) ||
      row.original_currency !== (known?.currency ?? null) ||
      !nullable(row.projection_id, value.sourceProjection?.projectionId ?? null) ||
      row.projection_row_key !== (value.sourceProjection?.rowKey ?? null) ||
      !nullable(
        row.link_workload_id,
        value.scope.kind === 'direct_workload' ? value.scope.projectWorkloadId : null,
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getCostLineRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CostLineRevision | null> {
    const result = await this.database.execute(
      sql`select l.*,w.project_workload_id as link_workload_id from tca_cost_line_revisions l left join tca_cost_line_workloads w on w.line_revision_id=l.id where l.id=${revisionId} and l.organization_id=${scope.organizationId} and l.data_mode=${scope.dataMode}`,
    )
    if (result.rows[0] === undefined) return null
    const value = this.line(result.rows[0])
    const boundary = await this.getBoundaryRevision(scope, value.boundaryRevisionId)
    if (boundary === null) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.evidenceReferences(value, boundary, false)
    await this.supportReference(value)
    return value
  }
  async saveLedgerRevision(
    scope: EnterpriseScope,
    input: Parameters<CostLedgerRepository['saveLedgerRevision']>[1],
  ): Promise<boolean> {
    this.write()
    const result = await this.database.execute(
        sql`select * from tca_ledgers where id=${input.revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
      ),
      row = result.rows[0]
    if (row === undefined) throw new PlatformError('NOT_FOUND')
    if (
      row.generation !== input.expectedGeneration ||
      !nullable(row.current_revision_id, input.expectedRevisionId)
    )
      return false
    const value = parseTcaRevision(input.revision, costLedgerRevisionSchema)
    assertSameEnterpriseScope(scope, value)
    this.hash(value)
    if (
      value.revisionNo !== input.expectedGeneration + 1 ||
      !nullable(value.parentRevisionId, input.expectedRevisionId) ||
      Date.parse(value.createdAt) < time(row.updated_at)
    )
      throw new PlatformError('VALIDATION_FAILED')
    const boundary = await this.getBoundaryRevision(scope, value.boundaryRevisionId)
    if (boundary === null) throw new PlatformError('NOT_FOUND')
    for (const line of value.lines) {
      await this.evidenceReferences(line, boundary, true, value.createdAt)
      await this.supportReference(line)
    }
    evaluateCostLedger(boundary, value)
    if (value.lines.length > 0) {
      const persisted = await this.database.execute(
        sql`select l.*,w.project_workload_id as link_workload_id from tca_cost_line_revisions l left join tca_cost_line_workloads w on w.line_revision_id=l.id where l.organization_id=${scope.organizationId} and l.data_mode=${scope.dataMode} and l.boundary_revision_id=${boundary.id} and l.id in (${sql.join(
          value.lines.map((line) => sql`${line.id}::uuid`),
          sql`,`,
        )})`,
      )
      const byId = new Map(
        persisted.rows.map((row) => {
          const fixed = this.line(row)
          return [fixed.id.toLowerCase(), fixed] as const
        }),
      )
      for (const line of value.lines) {
        const stored = byId.get(line.id.toLowerCase())
        if (stored === undefined) throw new PlatformError('NOT_FOUND')
        if (
          canonicalJson(toTcaRevisionPayload(stored)) !== canonicalJson(toTcaRevisionPayload(line))
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    await this.database.execute(
      sql`insert into tca_ledger_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id) values(${value.id},${value.organizationId},${value.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${JSON.stringify(toTcaRevisionPayload(value))}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.boundaryRevisionId})`,
    )
    const positions = new Map(value.lines.map((line, index) => [line.id.toLowerCase(), index]))
    for (const line of costInclusionGraph(value.lines).ordered)
      await this.database.execute(
        sql`insert into tca_ledger_lines(organization_id,data_mode,ledger_revision_id,boundary_revision_id,line_revision_id,line_entity_id,parent_line_entity_id,source_line_key,economic_event_id,inclusion,position) values(${value.organizationId},${value.dataMode},${value.id},${value.boundaryRevisionId},${line.id},${line.entityId},${line.includedInLineId},${line.sourceLineKey},${line.economicEventId},${line.inclusion},${positions.get(line.id.toLowerCase())!})`,
      )
    await this.database.execute(
      sql`update tca_ledgers set current_revision_id=${value.id},generation=${value.revisionNo},updated_at=${new Date(value.createdAt)} where id=${value.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return true
  }
  async getLedgerRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CostLedgerRevision | null> {
    const result = await this.database.execute(
        sql`select * from tca_ledger_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      ),
      row = result.rows[0]
    if (row === undefined) return null
    return memoReadonlyFixedProof(this.database, 'tca_ledger', { scope, revisionId, row }, () =>
      this.ledgerProof(scope, revisionId, row),
    )
  }
  private async ledgerProof(
    scope: EnterpriseScope,
    revisionId: string,
    row: Row,
  ): Promise<CostLedgerRevision> {
    const parsed = costLedgerRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    this.verified(row, value)
    if (!same(row.boundary_revision_id, value.boundaryRevisionId))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const members = await this.database.execute(
      sql`select l.*,w.project_workload_id as link_workload_id,m.position,m.line_entity_id,m.parent_line_entity_id,m.source_line_key as member_source,m.economic_event_id as member_event,m.inclusion as member_inclusion from tca_ledger_lines m join tca_cost_line_revisions l on l.id=m.line_revision_id left join tca_cost_line_workloads w on w.line_revision_id=l.id where m.ledger_revision_id=${revisionId} and m.organization_id=${scope.organizationId} and m.data_mode=${scope.dataMode} order by m.position`,
    )
    if (members.rows.length !== value.lines.length) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const [index, member] of members.rows.entries()) {
      const line = this.line(member)
      if (
        member.position !== index ||
        !same(member.line_entity_id, line.entityId) ||
        !nullable(member.parent_line_entity_id, line.includedInLineId) ||
        member.member_source !== line.sourceLineKey ||
        !same(member.member_event, line.economicEventId) ||
        member.member_inclusion !== line.inclusion ||
        canonicalJson(toTcaRevisionPayload(line)) !==
          canonicalJson(toTcaRevisionPayload(value.lines[index]!))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const boundary = await this.getBoundaryRevision(scope, value.boundaryRevisionId)
    if (boundary === null) throw new PlatformError('INTEGRITY_VIOLATION')
    // 이 호출 안의 정확한 고정 본문에만 검증 결과를 연결합니다. 쓰기 경로나 다음 조회에는 공유하지 않습니다.
    const fixedFactProof = new Set(value.lines.map((line) => fixedFactProofKey(boundary, line)))
    await this.validateDecisionFactInputs(boundary, value.lines)
    for (const line of value.lines) {
      await this.evidenceReferences(line, boundary, false, line.createdAt, fixedFactProof)
      await this.supportReference(line)
    }
    try {
      evaluateCostLedger(boundary, value)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }
}
