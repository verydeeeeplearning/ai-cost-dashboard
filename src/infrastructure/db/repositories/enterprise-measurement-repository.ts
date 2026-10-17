import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import {
  EnterpriseMeasurementParser,
  MEASUREMENT_CSV_VERSION,
  MEASUREMENT_JSON_VERSION,
} from '@/infrastructure/enterprise/measurement-parser'
import type {
  EnterpriseMeasurementRepository,
  MeasurementConfirmation,
} from '@/application/enterprise/ports/measurement-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from '@/domain/enterprise/outcome-definition'
import {
  assertWorkloadRequirementRevision,
  type WorkloadRequirementRevision,
} from '@/domain/enterprise/workload-requirement'
import {
  assertMeasurementDatasetRevision,
  assertMeasurementImport,
  type MeasurementDatasetRevision,
  type MeasurementImport,
} from '@/domain/enterprise/measurement-dataset'
import {
  assertEnterpriseSourceCapture,
  decideEnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import {
  enterpriseMeasurementRevisionHash,
  measurementDatasetRevisionSchema,
  measurementImportSchema,
  measurementValidationHash,
  outcomeDefinitionRevisionSchema,
  workloadRequirementRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { PlatformDatabase } from './platform-database'
type Row = Record<string, unknown>
const sameId = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const date = (v: unknown) => new Date(v as Date | string).getTime()
const nullableId = (a: unknown, b: unknown) => (a === null || b === null ? a === b : sameId(a, b))
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** 공개 발행을 수행하지 않으며 조직 scope의 실제 원문 bytes와 이용 조건을 대사합니다. */
export class DrizzleEnterpriseMeasurementRepository implements EnterpriseMeasurementRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write(): void {
    if (!this.inWriteTransaction)
      throw new Error('측정 쓰기는 쓰기 트랜잭션에서만 사용할 수 있습니다.')
  }
  private verified(
    row: Row,
    value: EnterpriseRevision & EnterpriseScope & { serviceId: string },
  ): void {
    if (
      !sameId(row.id, value.id) ||
      !sameId(row.entity_id, value.entityId) ||
      !sameId(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      !sameId(row.service_id, value.serviceId) ||
      row.revision_no !== value.revisionNo ||
      !nullableId(row.parent_revision_id, value.parentRevisionId) ||
      row.schema_version !== value.schemaVersion ||
      row.payload_hash !== value.payloadHash ||
      !sameId(row.created_by, value.createdBy) ||
      date(row.created_at) !== date(value.createdAt) ||
      enterpriseMeasurementRevisionHash(value) !== value.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private shape(
    row: Row,
    value: {
      unit: string
      populationId: string
      period: { start: string; end: string; timeZone: string }
    },
  ): boolean {
    return (
      row.unit === value.unit &&
      row.population_id === value.populationId &&
      date(row.period_start) === date(value.period.start) &&
      date(row.period_end) === date(value.period.end) &&
      row.time_zone === value.period.timeZone
    )
  }
  private async revisionParent(
    table: 'outcome_definition_revisions' | 'workload_requirement_revisions',
    revision: OutcomeDefinitionRevision | WorkloadRequirementRevision,
  ): Promise<void> {
    const guard = await this.database.execute(
      sql`update business_services set generation=generation where organization_id=${revision.organizationId} and data_mode=${revision.dataMode} and id=${revision.serviceId} and archived_at is null returning id`,
    )
    if (guard.rows.length !== 1) throw new PlatformError('NOT_FOUND')
    const result = await this.database.execute(
      sql`select id,revision_no from ${sql.raw(table)} where organization_id=${revision.organizationId} and data_mode=${revision.dataMode} and entity_id=${revision.entityId} order by revision_no desc limit 1`,
    )
    const latest = result.rows[0]
    if (
      latest === undefined
        ? revision.parentRevisionId !== null || revision.revisionNo !== 1
        : !sameId(latest.id, revision.parentRevisionId) ||
          revision.revisionNo !== Number(latest.revision_no) + 1
    )
      throw new PlatformError('STALE_REVISION')
  }
  async insertOutcomeDefinition(revision: OutcomeDefinitionRevision): Promise<void> {
    this.write()
    const value = outcomeDefinitionRevisionSchema.parse(revision)
    assertOutcomeDefinitionRevision(value)
    if (enterpriseMeasurementRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.revisionParent('outcome_definition_revisions', value)
    await this.database
      .execute(sql`insert into outcome_definition_revisions (id,organization_id,data_mode,service_id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,status,outcome_kind,outcome_unit,unit,population_id,period_start,period_end,time_zone)
      values (${value.id},${value.organizationId},${value.dataMode},${value.serviceId},${value.entityId},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.status},${value.outcomeKind},${value.outcomeUnit},${value.unit},${value.populationId},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone})`)
  }
  async getOutcomeDefinition(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<OutcomeDefinitionRevision | null> {
    const result = await this.database.execute(
      sql`select * from outcome_definition_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (row === undefined) return null
    return memoReadonlyFixedProof(
      this.database,
      'measurement',
      {
        kind: 'outcome_definition/1',
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        row,
      },
      () => this.outcomeDefinitionProof(row),
    )
  }
  private async outcomeDefinitionProof(row: Row): Promise<OutcomeDefinitionRevision> {
    const parsed = outcomeDefinitionRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    this.verified(row, parsed.data)
    if (
      !this.shape(row, parsed.data) ||
      row.status !== parsed.data.status ||
      row.outcome_kind !== parsed.data.outcomeKind ||
      row.outcome_unit !== parsed.data.outcomeUnit
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return parsed.data
  }
  async insertRequirement(revision: WorkloadRequirementRevision): Promise<void> {
    this.write()
    const value = workloadRequirementRevisionSchema.parse(revision),
      definition = await this.getOutcomeDefinition(value, value.definitionRevisionId)
    if (definition === null) throw new PlatformError('NOT_FOUND')
    assertWorkloadRequirementRevision(value, definition)
    if (enterpriseMeasurementRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.revisionParent('workload_requirement_revisions', value)
    await this.database
      .execute(sql`insert into workload_requirement_revisions (id,organization_id,data_mode,service_id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,definition_revision_id,status,unit,population_id,period_start,period_end,time_zone)
      values (${value.id},${value.organizationId},${value.dataMode},${value.serviceId},${value.entityId},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.definitionRevisionId},${value.status},${value.unit},${value.populationId},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone})`)
  }
  async getRequirement(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<WorkloadRequirementRevision | null> {
    const result = await this.database.execute(
      sql`select * from workload_requirement_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (row === undefined) return null
    return memoReadonlyFixedProof(
      this.database,
      'measurement',
      {
        kind: 'workload_requirement/1',
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        row,
      },
      () => this.requirementProof(row, scope),
    )
  }
  private async requirementProof(
    row: Row,
    scope: EnterpriseScope,
  ): Promise<WorkloadRequirementRevision> {
    const parsed = workloadRequirementRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const definition = await this.getOutcomeDefinition(scope, parsed.data.definitionRevisionId)
    if (definition === null) throw new PlatformError('INTEGRITY_VIOLATION')
    this.verified(row, parsed.data)
    try {
      assertWorkloadRequirementRevision(parsed.data, definition)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (
      !this.shape(row, parsed.data) ||
      row.status !== parsed.data.status ||
      !sameId(row.definition_revision_id, parsed.data.definitionRevisionId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return parsed.data
  }
  async previewImport(
    record: MeasurementImport,
    rawBytes: Uint8Array,
  ): Promise<{ importId: string; created: boolean }> {
    this.write()
    const value = measurementImportSchema.parse(record)
    if (
      value.state !== 'preview' ||
      value.generation !== 0 ||
      value.validationHash !== null ||
      rawBytes.byteLength > 5 * 1024 * 1024 ||
      sha(rawBytes) !== value.sourceHash
    )
      throw new PlatformError('INVALID_IMPORT')
    assertEnterpriseSourceCapture(value.rights, value.capture, value.createdAt, {
      hash: sha(rawBytes),
      byteLength: rawBytes.byteLength,
    })
    if (
      !decideEnterpriseSourceUse(value.rights, 'process', value.createdAt).allowed ||
      enterpriseMeasurementRevisionHash(value.rights) !== value.rights.payloadHash
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    if (value.capture.storageLocation !== `measurement-import:${value.id}`)
      throw new PlatformError('INVALID_IMPORT')
    const expectedMime =
      value.parserVersion === MEASUREMENT_CSV_VERSION
        ? 'text/csv'
        : value.parserVersion === MEASUREMENT_JSON_VERSION
          ? 'application/json'
          : null
    if (expectedMime === null) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    if (value.capture.mimeType !== expectedMime || value.capture.encoding !== 'utf-8')
      throw new PlatformError('UNSUPPORTED_MEDIA_TYPE')
    const normalized = new EnterpriseMeasurementParser().parse(
      rawBytes,
      value.measurementKind,
      value.parserVersion,
    )
    if (
      canonicalJson(normalized.records) !== canonicalJson(value.records) ||
      canonicalJson(normalized.errors) !== canonicalJson(value.errors)
    )
      throw new PlatformError('INVALID_IMPORT')
    const definition = await this.getOutcomeDefinition(value, value.definitionRevisionId)
    if (definition === null) throw new PlatformError('NOT_FOUND')
    assertMeasurementImport(value, definition)
    const existing = await this.database.execute(
      sql`select id from measurement_imports where organization_id=${value.organizationId} and data_mode=${value.dataMode} and service_id=${value.serviceId} and measurement_kind=${value.measurementKind} and source_hash=${value.sourceHash} and mapping_revision_id=${value.mappingRevisionId}`,
    )
    if (existing.rows[0] !== undefined) {
      const previous = await this.getImport(value, String(existing.rows[0].id))
      if (
        previous === null ||
        measurementValidationHash(previous) !== measurementValidationHash(value)
      )
        throw new PlatformError('REVISION_CONFLICT')
      return { importId: previous.id, created: false }
    }
    await this.database
      .execute(sql`insert into measurement_imports (id,organization_id,data_mode,service_id,definition_revision_id,measurement_kind,source_hash,mapping_revision_id,state,generation,validation_hash,raw_bytes,payload,created_by,created_at)
      values (${value.id},${value.organizationId},${value.dataMode},${value.serviceId},${value.definitionRevisionId},${value.measurementKind},${value.sourceHash},${value.mappingRevisionId},'preview',0,null,${Buffer.from(rawBytes)},${JSON.stringify(value)}::jsonb,${value.createdBy},${new Date(value.createdAt)})`)
    return { importId: value.id, created: true }
  }
  private async importRow(row: Row, scope: EnterpriseScope): Promise<MeasurementImport> {
    const body = row.payload
    if (body === null || typeof body !== 'object' || Array.isArray(body))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const parsed = measurementImportSchema.safeParse({
      ...body,
      state: row.state,
      generation: row.generation,
      validationHash: row.validation_hash,
    })
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data,
      bytes = row.raw_bytes as Uint8Array
    if (
      !sameId(row.id, value.id) ||
      !sameId(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      !sameId(row.service_id, value.serviceId) ||
      !sameId(row.definition_revision_id, value.definitionRevisionId) ||
      row.measurement_kind !== value.measurementKind ||
      row.source_hash !== value.sourceHash ||
      !sameId(row.mapping_revision_id, value.mappingRevisionId) ||
      !sameId(row.created_by, value.createdBy) ||
      date(row.created_at) !== date(value.createdAt) ||
      sha(bytes) !== value.sourceHash ||
      bytes.byteLength !== value.capture.byteLength ||
      enterpriseMeasurementRevisionHash(value.rights) !== value.rights.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    let normalized: ReturnType<EnterpriseMeasurementParser['parse']>
    try {
      normalized = new EnterpriseMeasurementParser().parse(
        bytes,
        value.measurementKind,
        value.parserVersion,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (
      canonicalJson(normalized.records) !== canonicalJson(value.records) ||
      canonicalJson(normalized.errors) !== canonicalJson(value.errors)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const definition = await this.getOutcomeDefinition(scope, value.definitionRevisionId)
    if (definition === null) throw new PlatformError('INTEGRITY_VIOLATION')
    try {
      assertMeasurementImport(value, definition)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }
  async getImport(scope: EnterpriseScope, importId: string): Promise<MeasurementImport | null> {
    const result = await this.database.execute(
      sql`select * from measurement_imports where id=${importId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (row === undefined) return null
    return memoReadonlyFixedProof(
      this.database,
      'measurement',
      {
        kind: 'measurement_import/1',
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        row,
      },
      () => this.importRow(row, scope),
    )
  }
  private async lockImport(scope: EnterpriseScope, importId: string): Promise<MeasurementImport> {
    const result = await this.database.execute(
      sql`select * from measurement_imports where id=${importId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    if (result.rows[0] === undefined) throw new PlatformError('NOT_FOUND')
    return this.importRow(result.rows[0], scope)
  }
  async validateImport(
    scope: EnterpriseScope,
    input: Parameters<EnterpriseMeasurementRepository['validateImport']>[1],
  ): Promise<boolean> {
    this.write()
    const record = await this.lockImport(scope, input.importId)
    if (
      record.generation !== input.expectedGeneration ||
      !sameId(record.mappingRevisionId, input.mappingRevisionId)
    )
      return false
    if (record.state !== 'preview') throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    if (
      input.validationHash !== measurementValidationHash(record) ||
      record.errors.some(
        (error) =>
          record.completeness.kind !== 'partial' ||
          !record.completeness.excludedRecordKeys.includes(error.sourceRecordKey),
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`update measurement_imports set state='validated',generation=generation+1,validation_hash=${input.validationHash} where id=${record.id}`,
    )
    return true
  }
  async rejectImport(
    scope: EnterpriseScope,
    input: Parameters<EnterpriseMeasurementRepository['rejectImport']>[1],
  ): Promise<boolean> {
    this.write()
    const record = await this.lockImport(scope, input.importId)
    if (record.generation !== input.expectedGeneration) return false
    if (!['preview', 'validated'].includes(record.state))
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    await this.database.execute(
      sql`update measurement_imports set state='rejected',generation=generation+1 where id=${record.id}`,
    )
    return true
  }
  async confirmImport(scope: EnterpriseScope, input: MeasurementConfirmation): Promise<boolean> {
    if (input.expectedRevisionId !== null || input.expectedGeneration !== 0)
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    return this.confirm(scope, input, false)
  }
  async replaceDataset(scope: EnterpriseScope, input: MeasurementConfirmation): Promise<boolean> {
    if (input.expectedRevisionId === null || input.expectedGeneration < 1)
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    return this.confirm(scope, input, true)
  }
  private async confirm(
    scope: EnterpriseScope,
    input: MeasurementConfirmation,
    replacing: boolean,
  ): Promise<boolean> {
    this.write()
    const record = await this.lockImport(scope, input.revision.sourceImportId)
    if (record.generation !== input.expectedImportGeneration) return false
    if (record.state !== 'validated') throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    if (
      record.validationHash !== input.validationHash ||
      record.validationHash !== measurementValidationHash(record)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (
      input.currentRights.sourceRevisionId !== record.sourceRevisionId ||
      input.currentRights.sourceKind !== record.provenance.sourceKind ||
      enterpriseMeasurementRevisionHash(input.currentRights) !== input.currentRights.payloadHash ||
      !['read', 'process', 'internal_report'].every(
        (use) =>
          decideEnterpriseSourceUse(
            input.currentRights,
            use as 'read' | 'process' | 'internal_report',
            input.revision.createdAt,
          ).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const revision = measurementDatasetRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, revision)
    const definition = await this.getOutcomeDefinition(scope, revision.definitionRevisionId)
    if (definition === null) throw new PlatformError('NOT_FOUND')
    assertMeasurementDatasetRevision(revision, definition)
    if (enterpriseMeasurementRevisionHash(revision) !== revision.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const comparable = (value: MeasurementImport | MeasurementDatasetRevision) => ({
      serviceId: value.serviceId,
      definitionRevisionId: value.definitionRevisionId,
      sourceHash: value.sourceHash,
      mappingRevisionId: value.mappingRevisionId,
      measurementKind: value.measurementKind,
      period: value.period,
      populationId: value.populationId,
      unit: value.unit,
      cohort: value.cohort,
      datumBasis: value.datumBasis,
      provenance: value.provenance,
      completeness: value.completeness,
      records: value.records,
      ...(value.workloadResultMetadata !== undefined
        ? { workloadResultMetadata: value.workloadResultMetadata }
        : {}),
    })
    if (
      canonicalJson(comparable(record)) !== canonicalJson(comparable(revision)) ||
      !nullableId(revision.parentRevisionId, input.expectedRevisionId) ||
      !nullableId(revision.supersedesRevisionId, input.expectedRevisionId) ||
      revision.revisionNo !== input.expectedGeneration + 1
    )
      throw new PlatformError('VALIDATION_FAILED')
    let result = await this.database.execute(
      sql`select * from measurement_datasets where id=${revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    if (result.rows[0] === undefined) {
      if (replacing) return false
      await this.database
        .execute(sql`insert into measurement_datasets (id,organization_id,data_mode,service_id,definition_revision_id,measurement_kind,population_id,unit,cohort_id,period_start,period_end,time_zone,current_revision_id,generation)
       values (${revision.entityId},${scope.organizationId},${scope.dataMode},${revision.serviceId},${revision.definitionRevisionId},${revision.measurementKind},${revision.populationId},${revision.unit},${revision.cohort.cohortId},${new Date(revision.period.start)},${new Date(revision.period.end)},${revision.period.timeZone},null,0)`)
      result = await this.database.execute(
        sql`select * from measurement_datasets where id=${revision.entityId} for update`,
      )
    }
    const head = result.rows[0]
    if (head === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      head.generation !== input.expectedGeneration ||
      !nullableId(head.current_revision_id, input.expectedRevisionId)
    )
      return false
    if (
      !sameId(head.service_id, revision.serviceId) ||
      !sameId(head.definition_revision_id, revision.definitionRevisionId) ||
      head.measurement_kind !== revision.measurementKind ||
      head.cohort_id !== revision.cohort.cohortId ||
      !this.shape(head, revision)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    await this.database
      .execute(sql`insert into measurement_dataset_revisions (id,organization_id,data_mode,service_id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,definition_revision_id,source_import_id,source_hash,mapping_revision_id,supersedes_revision_id,datum_basis,synthetic_dependency)
      values (${revision.id},${scope.organizationId},${scope.dataMode},${revision.serviceId},${revision.entityId},${revision.revisionNo},${revision.parentRevisionId},${revision.schemaVersion},${revision.payloadHash},${JSON.stringify(revision)}::jsonb,${revision.createdBy},${new Date(revision.createdAt)},${revision.definitionRevisionId},${revision.sourceImportId},${revision.sourceHash},${revision.mappingRevisionId},${revision.supersedesRevisionId},${revision.datumBasis},${revision.provenance.syntheticDependency})`)
    await this.database.execute(
      sql`update measurement_datasets set current_revision_id=${revision.id},generation=generation+1 where id=${revision.entityId}`,
    )
    await this.database.execute(
      sql`update measurement_imports set state='confirmed',generation=generation+1 where id=${record.id}`,
    )
    return true
  }
  async getDatasetRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<MeasurementDatasetRevision | null> {
    const result = await this.database.execute(
      sql`select * from measurement_dataset_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (row === undefined) return null
    return memoReadonlyFixedProof(
      this.database,
      'measurement',
      { organizationId: scope.organizationId, dataMode: scope.dataMode, row },
      async () => {
        const parsed = measurementDatasetRevisionSchema.safeParse(row.payload)
        if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
        const value = parsed.data
        this.verified(row, value)
        if (
          !sameId(row.definition_revision_id, value.definitionRevisionId) ||
          !sameId(row.source_import_id, value.sourceImportId) ||
          row.source_hash !== value.sourceHash ||
          !sameId(row.mapping_revision_id, value.mappingRevisionId) ||
          !nullableId(row.supersedes_revision_id, value.supersedesRevisionId) ||
          row.datum_basis !== value.datumBasis ||
          row.synthetic_dependency !== value.provenance.syntheticDependency
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const definition = await this.getOutcomeDefinition(scope, value.definitionRevisionId)
        if (definition === null) throw new PlatformError('INTEGRITY_VIOLATION')
        try {
          assertMeasurementDatasetRevision(value, definition)
        } catch {
          throw new PlatformError('INTEGRITY_VIOLATION')
        }
        return value
      },
    )
  }
  async currentDataset(
    scope: EnterpriseScope,
    datasetId: string,
  ): Promise<MeasurementDatasetRevision | null> {
    const result = await this.database.execute(
      sql`select current_revision_id from measurement_datasets where id=${datasetId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const id = result.rows[0]?.current_revision_id
    return id === null || id === undefined ? null : this.getDatasetRevision(scope, String(id))
  }
}
