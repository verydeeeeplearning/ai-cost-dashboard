import { DrizzleProviderInputReader } from './provider-input-reader'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseObservationRepository,
  ObservationHead,
} from '@/application/enterprise/ports/observation-repository'
import type { RevenueImport } from '@/application/enterprise/ports/revenue-import-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ObservationKind, ObservationRevision } from '@/domain/enterprise/observation-record'
import { observationRevisionSchema } from '@/infrastructure/persistence/enterprise-observation-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import {
  revenueImportSchema,
  revenueValidationHash,
} from '@/infrastructure/persistence/revenue-import-schema'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import type { PlatformDatabase } from './platform-database'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import { DrizzleEnterpriseMeasurementRepository } from './enterprise-measurement-repository'
const sha = (v: Uint8Array) => createHash('sha256').update(v).digest('hex')
const same = (a: unknown, b: unknown) =>
  a === null || b === null ? a === b : String(a).toLowerCase() === String(b).toLowerCase()
export class DrizzleEnterpriseObservationRepository implements EnterpriseObservationRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write() {
    if (!this.inWriteTransaction) throw new Error('관측 저장에는 쓰기 transaction이 필요합니다.')
  }
  async getRevision(
    scope: EnterpriseScope,
    kind: ObservationKind,
    id: string,
  ): Promise<ObservationRevision | null> {
    const result = await this.database.execute(
      sql`select * from observation_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind=${kind} and id=${id}`,
    )
    const row = result.rows[0]
    if (!row) return null
    return memoReadonlyFixedProof(
      this.database,
      'observation',
      {
        scope: { organizationId: scope.organizationId, dataMode: scope.dataMode },
        kind,
        id,
        row,
      },
      () => this.readRevisionProof(row),
    )
  }
  private async readRevisionProof(row: Record<string, unknown>): Promise<ObservationRevision> {
    const parsed = observationRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    if (
      !same(row.id, value.id) ||
      !same(row.entity_id, value.entityId) ||
      !same(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      !same(row.service_id, value.serviceId) ||
      row.record_kind !== value.recordKind ||
      row.revision_no !== value.revisionNo ||
      !same(row.parent_revision_id, value.parentRevisionId) ||
      row.schema_version !== value.schemaVersion ||
      row.payload_hash !== value.payloadHash ||
      !same(row.created_by, value.createdBy) ||
      new Date(row.created_at as string).getTime() !== Date.parse(value.createdAt) ||
      enterpriseMeasurementRevisionHash(value) !== value.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const [col, field] of [
      ['definition_revision_id', 'definitionRevisionId'],
      ['segment_revision_id', 'segmentRevisionId'],
      ['condition_revision_id', 'conditionRevisionId'],
      ['source_import_id', 'sourceImportId'],
      ['cost_ledger_revision_id', 'costLedgerRevisionId'],
      ['boundary_revision_id', 'boundaryRevisionId'],
      ['outcome_dataset_revision_id', 'outcomeDatasetRevisionId'],
    ] as const)
      if (!same(row[col], linkedId(value, field))) throw new PlatformError('INTEGRITY_VIOLATION')
    if (value.recordKind === 'commercial_plan')
      await new DrizzleProviderInputReader(this.database).validateCommercial(
        value,
        value,
        'integrity',
        value.createdAt,
      )
    if (value.recordKind === 'economic_evaluation') {
      await this.verifyEconomicManifest(value)
      const links = await this.database.execute(
        sql`select l.value_revision_id as id,r.payload_hash as "payloadHash" from observation_economic_value_revisions l join observation_revisions r on r.id=l.value_revision_id where l.economic_revision_id=${value.id} order by l.position`,
      )
      if (canonicalJson(links.rows) !== canonicalJson(value.document.manifest.valueRevisions))
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }
  private async verifyEconomicManifest(
    value: Extract<ObservationRevision, { recordKind: 'economic_evaluation' }>,
  ) {
    const d = parseEconomicEvaluationResult1(value.document),
      m = d.manifest
    const costs = new DrizzleCostLedgerRepository(this.database)
    const measurements = new DrizzleEnterpriseMeasurementRepository(this.database)
    const ledger = await costs.getLedgerRevision(value, m.costLedgerRevisionId)
    const boundary = await costs.getBoundaryRevision(value, m.boundaryRevisionId)
    const dataset = await measurements.getDatasetRevision(value, m.outcomeDatasetRevisionId)
    const definition = await measurements.getOutcomeDefinition(value, m.definitionRevisionId)
    if (
      !ledger ||
      !boundary ||
      !dataset ||
      !definition ||
      ledger.payloadHash !== m.costLedgerHash ||
      boundary.payloadHash !== m.boundaryHash ||
      dataset.payloadHash !== m.outcomeDatasetHash ||
      definition.payloadHash !== m.definitionHash ||
      ledger.boundaryRevisionId !== boundary.id ||
      dataset.definitionRevisionId !== definition.id ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== value.serviceId ||
      dataset.serviceId !== value.serviceId ||
      canonicalJson(boundary.period) !== canonicalJson(d.period) ||
      canonicalJson(dataset.period) !== canonicalJson(d.period) ||
      boundary.reportingCurrency !== d.currency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const ref of m.valueRevisions) {
      const claim = await this.getRevision(value, 'value_claim', ref.id)
      if (!claim || claim.payloadHash !== ref.payloadHash || claim.serviceId !== value.serviceId)
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async current(
    scope: EnterpriseScope,
    kind: ObservationKind,
    id: string,
  ): Promise<ObservationHead | null> {
    const result = await this.database.execute(
      sql`select current_revision_id,generation from observation_entities where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind=${kind} and id=${id}`,
    )
    const row = result.rows[0]
    if (!row || row.current_revision_id === null) return null
    const revision = await this.getRevision(scope, kind, String(row.current_revision_id))
    if (
      !revision ||
      revision.entityId.toLowerCase() !== id.toLowerCase() ||
      revision.revisionNo !== row.generation
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { revision, generation: Number(row.generation) }
  }
  async lockCurrent(
    scope: EnterpriseScope,
    kind: ObservationKind,
    id: string,
  ): Promise<ObservationHead | null> {
    this.write()
    const result = await this.database.execute(
      sql`select id from observation_entities where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind=${kind} and id=${id} for update`,
    )
    if (!result.rows[0]) return null
    return this.current(scope, kind, id)
  }
  async findSignal(
    scope: EnterpriseScope,
    conditionId: string,
    targetId: string,
    cause: string,
  ): Promise<ObservationHead | null> {
    const result = await this.database.execute(
      sql`select id from observation_entities where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind='review_signal' and condition_revision_id=${conditionId} and target_revision_id=${targetId} and cause_key=${cause}`,
    )
    return result.rows[0] ? this.current(scope, 'review_signal', String(result.rows[0].id)) : null
  }
  async save(
    value: ObservationRevision,
    expected: { revisionId: string | null; generation: number },
  ): Promise<boolean> {
    if (value.recordKind === 'revenue_dataset')
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    return this.saveRevision(value, expected)
  }
  private async saveRevision(
    input: ObservationRevision,
    expected: { revisionId: string | null; generation: number },
  ): Promise<boolean> {
    this.write()
    const value = observationRevisionSchema.parse(input)
    if (value.recordKind === 'commercial_plan')
      await new DrizzleProviderInputReader(this.database).validateCommercial(
        value,
        value,
        'process',
        new Date().toISOString(),
      )
    if (value.recordKind === 'economic_evaluation') await this.verifyEconomicManifest(value)
    if (enterpriseMeasurementRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      !same(value.parentRevisionId, expected.revisionId) ||
      value.revisionNo !== expected.generation + 1
    )
      throw new PlatformError('VALIDATION_FAILED')
    if ('segmentRevisionId' in value) {
      const segment = await this.getRevision(value, 'customer_segment', value.segmentRevisionId)
      if (!segment || !same(segment.serviceId, value.serviceId))
        throw new PlatformError('NOT_FOUND')
    }
    if (value.recordKind === 'review_signal') {
      const condition = await this.getRevision(value, 'review_condition', value.conditionRevisionId)
      if (
        !condition ||
        condition.recordKind !== 'review_condition' ||
        !same(condition.serviceId, value.serviceId) ||
        !same(condition.targetRevisionId, value.targetRevisionId)
      )
        throw new PlatformError('NOT_FOUND')
    }
    let result = await this.database.execute(
      sql`select * from observation_entities where organization_id=${value.organizationId} and data_mode=${value.dataMode} and record_kind=${value.recordKind} and id=${value.entityId} for update`,
    )
    if (!result.rows[0]) {
      if (expected.generation !== 0 || expected.revisionId !== null) return false
      await this.database.execute(
        sql`insert into observation_entities(id,organization_id,data_mode,service_id,record_kind,current_revision_id,generation,condition_revision_id,target_revision_id,cause_key) values(${value.entityId},${value.organizationId},${value.dataMode},${value.serviceId},${value.recordKind},null,0,${value.recordKind === 'review_signal' ? value.conditionRevisionId : null},${value.recordKind === 'review_signal' ? value.targetRevisionId : null},${value.recordKind === 'review_signal' ? value.causeKey : null})`,
      )
      result = await this.database.execute(
        sql`select * from observation_entities where id=${value.entityId} for update`,
      )
    }
    const head = result.rows[0]!
    if (
      head.generation !== expected.generation ||
      !same(head.current_revision_id, expected.revisionId)
    )
      return false
    if (!same(head.service_id, value.serviceId))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (value.recordKind === 'revenue_dataset' && head.generation > 0) {
      const prior = await this.getRevision(
        value,
        'revenue_dataset',
        String(head.current_revision_id),
      )
      if (
        !prior ||
        prior.recordKind !== 'revenue_dataset' ||
        prior.definitionRevisionId !== value.definitionRevisionId ||
        prior.segmentRevisionId !== value.segmentRevisionId ||
        canonicalJson(prior.period) !== canonicalJson(value.period)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    if (
      value.recordKind === 'review_signal' &&
      (!same(head.condition_revision_id, value.conditionRevisionId) ||
        !same(head.target_revision_id, value.targetRevisionId) ||
        head.cause_key !== value.causeKey)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into observation_revisions(id,organization_id,data_mode,service_id,record_kind,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,definition_revision_id,segment_revision_id,condition_revision_id,source_import_id,cost_ledger_revision_id,boundary_revision_id,outcome_dataset_revision_id) values(${value.id},${value.organizationId},${value.dataMode},${value.serviceId},${value.recordKind},${value.entityId},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy},${new Date(value.createdAt)},${linkedId(value, 'definitionRevisionId')},${'segmentRevisionId' in value ? value.segmentRevisionId : null},${value.recordKind === 'review_signal' ? value.conditionRevisionId : null},${value.recordKind === 'revenue_dataset' ? value.sourceImportId : null},${linkedId(value, 'costLedgerRevisionId')},${linkedId(value, 'boundaryRevisionId')},${linkedId(value, 'outcomeDatasetRevisionId')})`,
    )
    if (value.recordKind === 'economic_evaluation')
      for (const [position, ref] of value.document.manifest.valueRevisions.entries())
        await this.database.execute(
          sql`insert into observation_economic_value_revisions(organization_id,data_mode,service_id,economic_revision_id,value_revision_id,position) values(${value.organizationId},${value.dataMode},${value.serviceId},${value.id},${ref.id},${position})`,
        )
    await this.database.execute(
      sql`update observation_entities set current_revision_id=${value.id},generation=generation+1 where id=${value.entityId}`,
    )
    return true
  }
  async previewRevenue(input: RevenueImport, raw: Uint8Array) {
    this.write()
    const value = revenueImportSchema.parse(input)
    const parsed = new EnterpriseRevenueParser().parse(raw, value.parserVersion)
    if (
      value.state !== 'preview' ||
      value.generation !== 0 ||
      value.validationHash !== null ||
      sha(raw) !== value.sourceHash ||
      canonicalJson(parsed.records) !== canonicalJson(value.records) ||
      canonicalJson(parsed.errors) !== canonicalJson(value.errors)
    )
      throw new PlatformError('INVALID_IMPORT')
    const result = await this.database.execute(
      sql`select id from observation_revenue_imports where organization_id=${value.organizationId} and data_mode=${value.dataMode} and service_id=${value.serviceId} and source_hash=${value.sourceHash} and mapping_revision_id=${value.mappingRevisionId}`,
    )
    if (result.rows[0]) {
      const previous = await this.getRevenueImport(value, String(result.rows[0].id))
      if (!previous || revenueValidationHash(previous) !== revenueValidationHash(value))
        throw new PlatformError('REVISION_CONFLICT')
      return { importId: previous.id, created: false }
    }
    await this.database.execute(
      sql`insert into observation_revenue_imports(id,organization_id,data_mode,service_id,definition_revision_id,segment_revision_id,mapping_revision_id,source_hash,parser_version,raw_bytes,payload,state,generation,validation_hash) values(${value.id},${value.organizationId},${value.dataMode},${value.serviceId},${value.definitionRevisionId},${value.segmentRevisionId},${value.mappingRevisionId},${value.sourceHash},${value.parserVersion},${Buffer.from(raw)},${JSON.stringify(value)}::jsonb,'preview',0,null)`,
    )
    return { importId: value.id, created: true }
  }
  async getRevenueImport(scope: EnterpriseScope, id: string): Promise<RevenueImport | null> {
    const result = await this.database.execute(
      sql`select * from observation_revenue_imports where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const row = result.rows[0]
    if (!row) return null
    const payload = row.payload
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const parsed = revenueImportSchema.safeParse({
      ...payload,
      state: row.state,
      generation: row.generation,
      validationHash: row.validation_hash,
    })
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    if (
      !same(value.id, row.id) ||
      !same(value.organizationId, row.organization_id) ||
      value.dataMode !== row.data_mode ||
      !same(value.serviceId, row.service_id) ||
      !same(value.definitionRevisionId, row.definition_revision_id) ||
      !same(value.segmentRevisionId, row.segment_revision_id) ||
      !same(value.mappingRevisionId, row.mapping_revision_id) ||
      value.sourceHash !== row.source_hash ||
      sha(row.raw_bytes as Uint8Array) !== value.sourceHash ||
      value.parserVersion !== row.parser_version
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const normalized = new EnterpriseRevenueParser().parse(
      row.raw_bytes as Uint8Array,
      value.parserVersion,
    )
    if (
      canonicalJson(normalized.records) !== canonicalJson(value.records) ||
      canonicalJson(normalized.errors) !== canonicalJson(value.errors)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  private async lockRevenue(scope: EnterpriseScope, id: string) {
    this.write()
    await this.database.execute(
      sql`select id from observation_revenue_imports where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} for update`,
    )
    const value = await this.getRevenueImport(scope, id)
    if (!value) throw new PlatformError('NOT_FOUND')
    return value
  }
  async validateRevenue(scope: EnterpriseScope, id: string, generation: number) {
    const value = await this.lockRevenue(scope, id)
    if (value.generation !== generation) return false
    if (value.state !== 'preview' || value.errors.length > 0)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`update observation_revenue_imports set state='validated',generation=generation+1,validation_hash=${revenueValidationHash(value)} where id=${value.id}`,
    )
    return true
  }
  async rejectRevenue(scope: EnterpriseScope, id: string, generation: number) {
    const value = await this.lockRevenue(scope, id)
    if (value.generation !== generation) return false
    if (!['preview', 'validated'].includes(value.state))
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    await this.database.execute(
      sql`update observation_revenue_imports set state='rejected',generation=generation+1 where id=${value.id}`,
    )
    return true
  }
  async confirmRevenue(
    revision: Extract<ObservationRevision, { recordKind: 'revenue_dataset' }>,
    expected: { revisionId: string | null; generation: number },
    generation: number,
    validationHash: string,
  ) {
    const value = await this.lockRevenue(revision, revision.sourceImportId)
    if (value.generation !== generation) return false
    if (
      value.state !== 'validated' ||
      value.validationHash !== validationHash ||
      revenueValidationHash(value) !== validationHash
    )
      throw new PlatformError('VALIDATION_FAILED')
    const {
      id: _id,
      sourceRevisionId: _src,
      parserVersion: _parser,
      createdBy: _actor,
      createdAt: _at,
      state: _state,
      generation: _gen,
      validationHash: _hash,
      errors: _errors,
      ...source
    } = value
    void _id
    void _src
    void _parser
    void _actor
    void _at
    void _state
    void _gen
    void _hash
    void _errors
    const compare = Object.fromEntries(
      Object.keys(source).map((k) => [k, revision[k as keyof typeof revision]]),
    )
    if (canonicalJson(compare) !== canonicalJson(source))
      throw new PlatformError('VALIDATION_FAILED')
    if (!(await this.saveRevision(revision, expected))) return false
    await this.database.execute(
      sql`update observation_revenue_imports set state='confirmed',generation=generation+1 where id=${value.id}`,
    )
    return true
  }
}

function linkedId(value: ObservationRevision, field: string): string | null {
  if (value.recordKind === 'economic_evaluation' && field in value.document.manifest) {
    const id = value.document.manifest[field as keyof typeof value.document.manifest]
    return typeof id === 'string' ? id : null
  }
  if (field in value) {
    const id = value[field as keyof typeof value]
    return typeof id === 'string' ? id : null
  }
  return null
}
