import 'server-only'
import type {
  DecisionEvaluationOptionCandidate,
  DecisionEvaluationOptionsQuery,
} from '@/application/enterprise/dtos/decision-evaluation-options'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseEvaluationRepository,
  StoredDecisionEvaluation,
  StoredDecisionWorkflowEvaluation,
} from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertDecisionRecord, type DecisionRecord } from '@/domain/enterprise/decision-case'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { decisionRecordSchema } from '@/infrastructure/persistence/decision-case-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleDecisionCaseRepository } from './decision-case-repository'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import { reproduceDecisionWorkflow } from '@/infrastructure/enterprise/decision-workflow-engine-registry'
import { DrizzleTcaEvaluationRepository } from './tca-evaluation-repository'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import type { FixedDecisionTcaInput } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import type { DecisionInputManifest } from '@/domain/enterprise/decision-evaluation'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { parseSupplyChainEvaluation } from '@/infrastructure/persistence/supply-chain-evaluation-schema'
import { verifyReadonlySupplyChainProof } from '../readonly-supply-chain-proof'
import { DrizzleDecisionAnalysisJobRepository } from './decision-analysis-job-repository'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import { supplyChainExecutionEligibleIds } from '@/application/enterprise/supply-chain-selection'

type Row = Record<string, unknown>
const iso = (value: unknown) => new Date(value as Date | string).toISOString()
const sameId = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const optionalId = (a: unknown, b: unknown) => (a === null || b === null ? a === b : sameId(a, b))
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}

export class DrizzleEnterpriseEvaluationRepository implements EnterpriseEvaluationRepository {
  async listDecisionEvaluationOptions(
    scope: EnterpriseScope,
    caseId: string,
    options: DecisionEvaluationOptionsQuery,
  ) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(caseId)
    if (options.caseRevisionId !== undefined) assertEnterpriseUuid(options.caseRevisionId)
    const limit = options.limit ?? 20
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
      throw new PlatformError('VALIDATION_FAILED')
    const binding = {
      version: 1,
      organizationId: scope.organizationId.toLowerCase(),
      dataMode: scope.dataMode,
      caseId: caseId.toLowerCase(),
      caseRevisionId: options.caseRevisionId?.toLowerCase() ?? null,
      sort: 'createdAt_desc_id_desc',
    }
    let after: { createdAtKey: string; id: string } | null = null
    if (options.cursor !== undefined) {
      try {
        if (
          !options.cursor ||
          options.cursor.length > 2048 ||
          !/^[A-Za-z0-9_-]+$/.test(options.cursor)
        )
          throw new Error('cursor')
        const value: unknown = JSON.parse(Buffer.from(options.cursor, 'base64url').toString('utf8'))
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('cursor')
        const record = value as Record<string, unknown>
        if (
          Object.keys(record).sort().join(',') !==
          [...Object.keys(binding), 'createdAt', 'createdAtKey', 'id'].sort().join(',')
        )
          throw new Error('cursor')
        for (const [key, expected] of Object.entries(binding))
          if (record[key] !== expected) throw new Error('cursor')
        if (
          typeof record.createdAt !== 'string' ||
          typeof record.createdAtKey !== 'string' ||
          typeof record.id !== 'string'
        )
          throw new Error('cursor')
        assertEnterpriseTimestamp(record.createdAt, 'cursor.createdAt')
        assertEnterpriseUuid(record.id)
        if (
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(record.createdAtKey) ||
          new Date(record.createdAtKey).toISOString() !== record.createdAt
        )
          throw new Error('cursor')
        after = { createdAtKey: record.createdAtKey, id: record.id }
      } catch {
        throw new PlatformError('VALIDATION_FAILED')
      }
    }
    const revision =
      options.caseRevisionId === undefined
        ? sql``
        : sql`and e.case_revision_id=${options.caseRevisionId}`
    const position =
      after === null
        ? sql``
        : sql`and (e.created_at,e.id)<(${after.createdAtKey}::timestamptz,${after.id}::uuid)`
    const result = await this.database.execute(sql`
      select e.id,e.organization_id,e.data_mode,e.case_revision_id,e.created_at,e.format,e.version,
        to_char(e.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at_key
      from enterprise_decision_evaluations e
      join enterprise_decision_case_revisions r on r.id=e.case_revision_id
        and r.organization_id=e.organization_id and r.data_mode=e.data_mode
      where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode}
        and r.case_id=${caseId} ${revision} ${position}
      order by e.created_at desc,e.id desc limit ${limit + 1}
    `)
    const items: DecisionEvaluationOptionCandidate[] = result.rows.slice(0, limit).map((row) => ({
      organizationId: String(row.organization_id),
      dataMode: scope.dataMode,
      id: String(row.id),
      caseRevisionId: String(row.case_revision_id),
      createdAt: iso(row.created_at),
      format: String(row.format),
      version: Number(row.version),
    }))
    const last = items.at(-1)
    return {
      items,
      nextCursor:
        result.rows.length > limit && last
          ? Buffer.from(
              JSON.stringify({
                ...binding,
                createdAt: last.createdAt,
                createdAtKey: String(result.rows[limit - 1]!.created_at_key),
                id: last.id,
              }),
            ).toString('base64url')
          : null,
    }
  }
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write(): void {
    if (!this.inWriteTransaction)
      throw new Error('평가·선택 기록은 쓰기 트랜잭션 안에서만 저장할 수 있습니다.')
  }
  private assertSupplyChainRecord(record: StoredSupplyChainEvaluation) {
    assertEnterpriseScope(record)
    assertEnterpriseUuid(record.id)
    assertEnterpriseUuid(record.createdBy)
    assertEnterpriseTimestamp(record.createdAt, 'createdAt')
  }
  private async validateSupplyChainReferences(
    record: StoredSupplyChainEvaluation,
    document: StoredSupplyChainEvaluation['document'],
  ) {
    const fixed = document.inputManifest.input
    if (
      record.organizationId !== fixed.organizationId ||
      record.dataMode !== fixed.dataMode ||
      record.caseRevisionId !== fixed.caseRevisionId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const cases = new DrizzleDecisionCaseRepository(this.database)
    const actualCase = await cases.getRevision(record, record.caseRevisionId)
    if (
      !actualCase ||
      canonicalJson(actualCase) !== canonicalJson(fixed.canonicalInput.caseRevision)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const alternatives = await cases.listAlternativeRevisions(record, record.caseRevisionId)
    const byId = new Map(alternatives.map((actual) => [actual.id.toLowerCase(), actual]))
    const caseIds = new Set(actualCase.alternativeRevisionIds.map((id) => id.toLowerCase()))
    if (
      alternatives.length !== actualCase.alternativeRevisionIds.length ||
      alternatives.length !== fixed.canonicalInput.alternatives.length ||
      byId.size !== alternatives.length ||
      caseIds.size !== actualCase.alternativeRevisionIds.length ||
      alternatives.some(
        (actual) =>
          !sameId(actual.caseRevisionId, record.caseRevisionId) ||
          !caseIds.has(actual.id.toLowerCase()),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const alternative of fixed.canonicalInput.alternatives) {
      const actual = byId.get(alternative.id.toLowerCase())
      if (!actual || canonicalJson(alternativeToDto(actual)) !== canonicalJson(alternative))
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const receipt = document.inputManifest.receipt
    const result = await new DrizzleDecisionAnalysisJobRepository(this.database).getResult(
      record,
      receipt.jobId,
    )
    if (
      !result ||
      result.version !== 2 ||
      result.id !== receipt.resultId ||
      result.payloadHash !== receipt.resultPayloadHash ||
      result.inputHash !== receipt.inputHash ||
      result.resultHash !== receipt.resultHash ||
      result.engineArtifactHash !== receipt.engineArtifactHash ||
      canonicalJson(result.output.document) !== canonicalJson(document.result)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await verifyReadonlySupplyChainProof(this.database, fixed, document.result)
    return document
  }
  async insertSupplyChain(record: StoredSupplyChainEvaluation): Promise<void> {
    this.write()
    this.assertSupplyChainRecord(record)
    const document = parseSupplyChainEvaluation(record.document)
    await this.validateSupplyChainReferences(record, document)
    const fixed = document.inputManifest.input
    await this.database.execute(
      sql`insert into enterprise_decision_evaluations (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by) values (${record.id},${record.organizationId},${record.dataMode},${record.caseRevisionId},${fixed.canonicalInput.caseRevision.baselineAlternativeRevisionId},${document.format},${document.version},${document.engineVersion},${document.fingerprint},${document.inputManifestHash},${document.resultHash},${JSON.stringify(document)}::jsonb,${new Date(record.createdAt)},${record.createdBy})`,
    )
    for (const alternative of fixed.canonicalInput.alternatives)
      await this.database.execute(
        sql`insert into enterprise_decision_evaluation_alternatives (organization_id,data_mode,evaluation_run_id,case_revision_id,alternative_revision_id) values (${record.organizationId},${record.dataMode},${record.id},${record.caseRevisionId},${alternative.id})`,
      )
  }
  async getSupplyChainById(
    scope: EnterpriseScope,
    id: string,
  ): Promise<StoredSupplyChainEvaluation | null> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const rows = await this.database.execute(
      sql`select * from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} and format='ai-cost-dashboard/token-supply-chain-evaluation'`,
    )
    const row = rows.rows[0]
    if (!row) return null
    return memoReadonlyFixedProof(
      this.database,
      'supply_chain',
      {
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        row,
      },
      async () => {
        const document = parseSupplyChainEvaluation(row.payload)
        if (
          row.version !== document.version ||
          row.engine_version !== document.engineVersion ||
          row.fingerprint !== document.fingerprint ||
          row.input_manifest_hash !== document.inputManifestHash ||
          row.result_hash !== document.resultHash ||
          !optionalId(
            row.baseline_alternative_revision_id,
            document.inputManifest.input.canonicalInput.caseRevision.baselineAlternativeRevisionId,
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const record = {
          ...scope,
          id: String(row.id),
          caseRevisionId: String(row.case_revision_id),
          document,
          createdAt: iso(row.created_at),
          createdBy: String(row.created_by),
        }
        this.assertSupplyChainRecord(record)
        await this.validateSupplyChainReferences(record, document)
        return record
      },
    )
  }
  async listSupplyChainByCase(
    scope: EnterpriseScope,
    caseId: string,
    limit: number,
  ): Promise<readonly StoredSupplyChainEvaluation[]> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(caseId)
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = await this.database.execute(
      sql`select e.id from enterprise_decision_evaluations e join enterprise_decision_case_revisions c on (c.organization_id,c.data_mode,c.id)=(e.organization_id,e.data_mode,e.case_revision_id) where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode} and c.case_id=${caseId} and e.format='ai-cost-dashboard/token-supply-chain-evaluation' order by e.created_at desc,e.id desc limit ${limit}`,
    )
    const records: StoredSupplyChainEvaluation[] = []
    for (const row of rows.rows) {
      const record = await this.getSupplyChainById(scope, String(row.id))
      if (!record) throw new PlatformError('INTEGRITY_VIOLATION')
      records.push(record)
    }
    return records
  }
  private async caseInputs(
    record: StoredDecisionEvaluation | StoredDecisionWorkflowEvaluation,
    manifest: DecisionInputManifest,
  ) {
    const document = record.document
    if (
      !sameId(record.organizationId, document.result.organizationId) ||
      record.dataMode !== document.result.dataMode ||
      !sameId(record.caseRevisionId, manifest.caseRevisionId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const cases = new DrizzleDecisionCaseRepository(this.database)
    const caseValue = await cases.getRevision(record, record.caseRevisionId)
    if (
      caseValue === null ||
      caseValue.payloadHash !== manifest.casePayloadHash ||
      !optionalId(
        caseValue.baselineAlternativeRevisionId,
        manifest.baselineAlternativeRevisionId,
      ) ||
      !optionalId(caseValue.outcomeDefinitionRevisionId, manifest.outcomeDefinitionRevisionId) ||
      !optionalId(caseValue.requirementRevisionId, manifest.requirementRevisionId) ||
      !optionalId(caseValue.costBoundaryRevisionId, manifest.costBoundaryRevisionId) ||
      !optionalId(caseValue.reviewPolicyRevisionId, manifest.reviewPolicyRevisionId) ||
      caseValue.alternativeRevisionIds.length !== manifest.alternativeRevisions.length ||
      caseValue.alternativeRevisionIds.some(
        (id, index) => !sameId(id, manifest.alternativeRevisions[index]?.id),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    let syntheticDependency = false
    const alternatives = []
    for (const ref of manifest.alternativeRevisions) {
      const alternative = await cases.getAlternativeRevision(record, ref.id)
      if (
        !alternative ||
        alternative.payloadHash !== ref.payloadHash ||
        !sameId(alternative.caseRevisionId, record.caseRevisionId)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const components = alternative.components.map((component) => ({
        id: component.id,
        target: component.target,
        execution: component.execution,
        economicEventIds: [
          ...new Set(component.costLines.map((line) => line.economicEventId)),
        ].sort(),
      }))
      if (canonicalJson(components) !== canonicalJson(ref.components))
        throw new PlatformError('INTEGRITY_VIOLATION')
      syntheticDependency ||= alternative.syntheticDependency
      alternatives.push(alternative)
    }
    for (const result of document.result.alternativeResults) {
      for (const cost of [...Object.values(result.costs), result.totalCost, result.unitCost]) {
        const amount =
          cost.status === 'calculated'
            ? cost.value
            : cost.status === 'unknown'
              ? cost.knownPartial
              : undefined
        if (amount !== undefined && amount.currency !== caseValue.currency)
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    return { caseRevision: caseValue, alternatives, syntheticDependency }
  }
  private async validateReferences(record: StoredDecisionEvaluation): Promise<void> {
    const fixed = await this.caseInputs(record, record.document.result.inputManifest)
    if (fixed.syntheticDependency !== record.document.result.syntheticDependency)
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async validateWorkflow(record: StoredDecisionWorkflowEvaluation) {
    assertEnterpriseScope(record)
    assertEnterpriseUuid(record.id)
    assertEnterpriseUuid(record.createdBy)
    assertEnterpriseTimestamp(record.createdAt, 'createdAt')
    const fixed = await this.caseInputs(record, record.document.result.inputManifest.caseInput)
    const tca = new DrizzleTcaEvaluationRepository(this.database)
    const ledgers = new DrizzleCostLedgerRepository(this.database)
    const tcaInputs: FixedDecisionTcaInput[] = []
    for (const ref of record.document.result.inputManifest.tcaInputs) {
      const source = await tca.getById(record, ref.runId)
      if (!source || source.document.fingerprint !== ref.fingerprint)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const boundary = await ledgers.getBoundaryRevision(
        record,
        source.document.inputManifest.boundaryRevisionId,
      )
      if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
      tcaInputs.push({ alternativeRevisionId: ref.alternativeRevisionId, record: source, boundary })
    }
    const reproduced = await reproduceDecisionWorkflow(
      record.document,
      { ...fixed, tcaInputs },
      hasher,
    )
    if (canonicalJson(reproduced) !== canonicalJson(record.document))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async insertWorkflow(record: StoredDecisionWorkflowEvaluation): Promise<void> {
    this.write()
    const document = parseDecisionWorkflowEvaluation(record.document)
    await this.validateWorkflow({ ...record, document })
    const manifest = document.result.inputManifest
    await this.database.execute(
      sql`insert into enterprise_decision_evaluations (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by) values (${record.id},${record.organizationId},${record.dataMode},${record.caseRevisionId},${manifest.caseInput.baselineAlternativeRevisionId},${document.format},${document.version},${document.engineVersion},${document.fingerprint},${document.inputManifestHash},${document.resultHash},${JSON.stringify(document)}::jsonb,${new Date(record.createdAt)},${record.createdBy})`,
    )
    for (const alternative of manifest.caseInput.alternativeRevisions)
      await this.database.execute(
        sql`insert into enterprise_decision_evaluation_alternatives (organization_id,data_mode,evaluation_run_id,case_revision_id,alternative_revision_id) values (${record.organizationId},${record.dataMode},${record.id},${record.caseRevisionId},${alternative.id})`,
      )
    for (const ref of manifest.tcaInputs)
      await this.database.execute(
        sql`insert into enterprise_decision_evaluation_tca_inputs (organization_id,data_mode,evaluation_run_id,case_revision_id,alternative_revision_id,tca_run_id,tca_fingerprint) values (${record.organizationId},${record.dataMode},${record.id},${record.caseRevisionId},${ref.alternativeRevisionId},${ref.runId},${ref.fingerprint})`,
      )
  }
  async getWorkflowById(
    scope: EnterpriseScope,
    id: string,
  ): Promise<StoredDecisionWorkflowEvaluation | null> {
    const result = await this.database.execute(
      sql`select * from enterprise_decision_evaluations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/decision-workflow-evaluation'`,
    )
    const row = result.rows[0]
    if (!row) return null
    return memoReadonlyFixedProof(
      this.database,
      'workflow',
      { organizationId: scope.organizationId, dataMode: scope.dataMode, row },
      async () => {
        const document = parseDecisionWorkflowEvaluation(row.payload),
          manifest = document.result.inputManifest
        if (
          row.version !== document.version ||
          row.engine_version !== document.engineVersion ||
          row.fingerprint !== document.fingerprint ||
          row.input_manifest_hash !== document.inputManifestHash ||
          row.result_hash !== document.resultHash ||
          !sameId(
            row.baseline_alternative_revision_id,
            manifest.caseInput.baselineAlternativeRevisionId,
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const record = {
          ...scope,
          id: String(row.id),
          caseRevisionId: String(row.case_revision_id),
          document,
          createdBy: String(row.created_by),
          createdAt: iso(row.created_at),
        }
        await this.validateWorkflow(record)
        const links = await this.database.execute(
          sql`select alternative_revision_id,tca_run_id,tca_fingerprint from enterprise_decision_evaluation_tca_inputs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and evaluation_run_id=${id} and case_revision_id=${record.caseRevisionId} order by alternative_revision_id,tca_run_id`,
        )
        const expected = manifest.tcaInputs
          .map((ref) => ({
            alternative_revision_id: ref.alternativeRevisionId,
            tca_run_id: ref.runId,
            tca_fingerprint: ref.fingerprint,
          }))
          .sort(
            (a, b) =>
              a.alternative_revision_id.localeCompare(b.alternative_revision_id) ||
              a.tca_run_id.localeCompare(b.tca_run_id),
          )
        const alternatives = await this.database.execute(
          sql`select alternative_revision_id from enterprise_decision_evaluation_alternatives where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and evaluation_run_id=${id} and case_revision_id=${record.caseRevisionId} order by alternative_revision_id`,
        )
        if (
          canonicalJson(links.rows) !== canonicalJson(expected) ||
          canonicalJson(alternatives.rows.map((r) => r.alternative_revision_id)) !==
            canonicalJson(manifest.caseInput.alternativeRevisions.map((a) => a.id).sort())
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        return record
      },
    )
  }
  async insert(record: StoredDecisionEvaluation): Promise<void> {
    this.write()
    assertEnterpriseScope(record)
    assertEnterpriseUuid(record.id, 'id')
    assertEnterpriseUuid(record.caseRevisionId, 'caseRevisionId')
    assertEnterpriseUuid(record.createdBy, 'createdBy')
    assertEnterpriseTimestamp(record.createdAt, 'createdAt')
    const value = {
      ...record,
      document: parseEnterpriseDecisionEvaluationDocument(record.document),
    }
    await this.validateReferences(value)
    const document = value.document
    await this.database.execute(
      sql`insert into enterprise_decision_evaluations (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by) values (${value.id},${value.organizationId},${value.dataMode},${value.caseRevisionId},${document.result.inputManifest.baselineAlternativeRevisionId},${document.format},${document.version},${document.engineVersion},${document.fingerprint},${document.inputManifestHash},${document.resultHash},${JSON.stringify(document)}::jsonb,${new Date(value.createdAt)},${value.createdBy})`,
    )
    for (const alternative of document.result.inputManifest.alternativeRevisions)
      await this.database.execute(
        sql`insert into enterprise_decision_evaluation_alternatives (organization_id,data_mode,evaluation_run_id,case_revision_id,alternative_revision_id) values (${value.organizationId},${value.dataMode},${value.id},${value.caseRevisionId},${alternative.id})`,
      )
  }
  private async read(row: Row): Promise<StoredDecisionEvaluation> {
    const document = parseEnterpriseDecisionEvaluationDocument(row.payload)
    if (
      row.format !== document.format ||
      row.version !== document.version ||
      row.engine_version !== document.engineVersion ||
      row.fingerprint !== document.fingerprint ||
      row.input_manifest_hash !== document.inputManifestHash ||
      row.result_hash !== document.resultHash ||
      !sameId(
        row.baseline_alternative_revision_id,
        document.result.inputManifest.baselineAlternativeRevisionId,
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const value: StoredDecisionEvaluation = {
      id: String(row.id),
      organizationId: String(row.organization_id),
      dataMode: document.result.dataMode,
      caseRevisionId: String(row.case_revision_id),
      document,
      createdAt: iso(row.created_at),
      createdBy: String(row.created_by),
    }
    if (row.data_mode !== value.dataMode) throw new PlatformError('INTEGRITY_VIOLATION')
    assertEnterpriseScope(value)
    assertEnterpriseUuid(value.id, 'id')
    assertEnterpriseUuid(value.createdBy, 'createdBy')
    await this.validateReferences(value)
    const alternatives = await this.database.execute(
      sql`select alternative_revision_id from enterprise_decision_evaluation_alternatives where evaluation_run_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} and case_revision_id=${value.caseRevisionId} order by alternative_revision_id`,
    )
    const expected = document.result.inputManifest.alternativeRevisions
      .map((ref) => ref.id.toLowerCase())
      .sort()
    if (
      canonicalJson(
        alternatives.rows.map((ref) => String(ref.alternative_revision_id).toLowerCase()),
      ) !== canonicalJson(expected)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getById(scope: EnterpriseScope, id: string): Promise<StoredDecisionEvaluation | null> {
    const result = await this.database.execute(
      sql`select * from enterprise_decision_evaluations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/decision-evaluation'`,
    )
    return result.rows[0] === undefined ? null : this.read(result.rows[0])
  }
  async listWorkflowByCase(scope: EnterpriseScope, caseId: string, limit: number) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(caseId)
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const result = await this.database.execute(sql`
      select e.id from enterprise_decision_evaluations e
      join enterprise_decision_case_revisions r on r.id=e.case_revision_id
        and r.organization_id=e.organization_id and r.data_mode=e.data_mode
      where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode}
        and r.case_id=${caseId} and e.format='ai-cost-dashboard/decision-workflow-evaluation'
      order by e.created_at desc,e.id desc limit ${limit}
    `)
    const records = await Promise.all(
      result.rows.map((row) => this.getWorkflowById(scope, String(row.id))),
    )
    if (records.some((record) => record === null)) throw new PlatformError('INTEGRITY_VIOLATION')
    return records.map((record) => record!)
  }
  async listByCaseRevision(
    scope: EnterpriseScope,
    caseRevisionId: string,
    limit: number,
  ): Promise<readonly StoredDecisionEvaluation[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const result = await this.database.execute(
      sql`select * from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_revision_id=${caseRevisionId} and format='ai-cost-dashboard/decision-evaluation' order by created_at desc,id desc limit ${limit}`,
    )
    return Promise.all(result.rows.map((row) => this.read(row)))
  }
  private async recordEvaluationRef(
    scope: EnterpriseScope,
    id: string,
    evaluationContractVersion?: 'token-supply-chain/1',
  ) {
    if (evaluationContractVersion === 'token-supply-chain/1') {
      const supply = await this.getSupplyChainById(scope, id)
      return supply
        ? {
            ...scope,
            evaluationRunId: supply.id,
            caseRevisionId: supply.caseRevisionId,
            evaluationContractVersion,
            alternativeRevisionIds: supply.document.result.rows.map((v) => v.alternativeRevisionId),
            executionEligibleAlternativeRevisionIds: supplyChainExecutionEligibleIds(
              supply.document.result,
            ),
          }
        : null
    }
    const legacy = await this.getById(scope, id)
    if (legacy)
      return {
        ...scope,
        evaluationRunId: legacy.id,
        caseRevisionId: legacy.caseRevisionId,
        alternativeRevisionIds: legacy.document.result.inputManifest.alternativeRevisions.map(
          (ref) => ref.id,
        ),
      }
    const workflow = await this.getWorkflowById(scope, id)
    return workflow
      ? {
          ...scope,
          evaluationRunId: workflow.id,
          caseRevisionId: workflow.caseRevisionId,
          alternativeRevisionIds:
            workflow.document.result.inputManifest.caseInput.alternativeRevisions.map(
              (ref) => ref.id,
            ),
        }
      : null
  }
  async appendDecisionRecord(
    record: DecisionRecord,
    expectedCurrentDecisionRecordId: string | null,
  ): Promise<void> {
    this.write()
    const value = decisionRecordSchema.parse(record)
    const evaluation = await this.recordEvaluationRef(
      value,
      value.evaluationRunId,
      value.evaluationContractVersion,
    )
    if (!evaluation) throw new PlatformError('NOT_FOUND')
    const owner = await this.database.execute(
      sql`select c.case_id from enterprise_decision_case_revisions c join enterprise_decision_cases i on i.id=c.case_id and i.organization_id=c.organization_id and i.data_mode=c.data_mode where c.id=${value.caseRevisionId} and c.organization_id=${value.organizationId} and c.data_mode=${value.dataMode} for update of i`,
    )
    if (!owner.rows[0]) throw new PlatformError('NOT_FOUND')
    const previous = await this.getCurrentDecisionRecord(value, String(owner.rows[0].case_id))
    if (!optionalId(previous?.id ?? null, expectedCurrentDecisionRecordId))
      throw new PlatformError('STALE_REVISION')
    if (!optionalId(value.supersedesRecordId, expectedCurrentDecisionRecordId))
      throw new PlatformError('VALIDATION_FAILED')
    assertDecisionRecord(value, evaluation)
    await this.database.execute(
      sql`insert into enterprise_decision_records (id,organization_id,data_mode,case_revision_id,evaluation_run_id,selection_type,selected_alternative_revision_id,supersedes_record_id,payload,recorded_at,recorded_by) values (${value.id},${value.organizationId},${value.dataMode},${value.caseRevisionId},${value.evaluationRunId},${value.selectionType},${value.selectedAlternativeRevisionId},${value.supersedesRecordId},${JSON.stringify(value)}::jsonb,${new Date(value.recordedAt)},${value.recordedBy})`,
    )
  }
  async getCurrentDecisionRecord(
    scope: EnterpriseScope,
    caseId: string,
  ): Promise<DecisionRecord | null> {
    const result = await this.database.execute(
      sql`select r.id from enterprise_decision_records r join enterprise_decision_case_revisions c on c.id=r.case_revision_id and c.organization_id=r.organization_id and c.data_mode=r.data_mode where c.case_id=${caseId} and r.organization_id=${scope.organizationId} and r.data_mode=${scope.dataMode} and not exists (select 1 from enterprise_decision_records next where next.supersedes_record_id=r.id) limit 2`,
    )
    if (result.rows.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
    return result.rows[0] ? this.getDecisionRecord(scope, String(result.rows[0].id)) : null
  }
  async getDecisionRecord(scope: EnterpriseScope, id: string): Promise<DecisionRecord | null> {
    const result = await this.database.execute(
      sql`select * from enterprise_decision_records where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (!row) return null
    const parsed = decisionRecordSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    if (
      !sameId(row.id, value.id) ||
      !sameId(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      !sameId(row.case_revision_id, value.caseRevisionId) ||
      !sameId(row.evaluation_run_id, value.evaluationRunId) ||
      row.selection_type !== value.selectionType ||
      !optionalId(row.selected_alternative_revision_id, value.selectedAlternativeRevisionId) ||
      !optionalId(row.supersedes_record_id, value.supersedesRecordId) ||
      !sameId(row.recorded_by, value.recordedBy) ||
      Date.parse(iso(row.recorded_at)) !== Date.parse(value.recordedAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const evaluation = await this.recordEvaluationRef(
      scope,
      value.evaluationRunId,
      value.evaluationContractVersion,
    )
    if (!evaluation) throw new PlatformError('INTEGRITY_VIOLATION')
    try {
      assertDecisionRecord(value, evaluation)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }
}
