import { DrizzleDecisionAnalysisModelRepository } from './decision-analysis-model-repository'
import { evaluateDecisionMultiAxisAtArtifact } from '@/infrastructure/enterprise/decision-multi-axis-engine-registry'
import { readFixedDecisionAxisComponents } from '@/application/enterprise/read-fixed-decision-axis-components'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import { DrizzleTcaEvaluationRepository } from './tca-evaluation-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  reproduceDecisionSensitivity,
  reproduceDecisionCostGraphs,
} from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterpriseTimestamp,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { DecisionAnalysisJobRevision } from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionAnalysisJobRepository } from '@/application/enterprise/ports/decision-analysis-jobs'
import { parseDecisionAnalysisJobResult } from '@/infrastructure/persistence/decision-analysis-job-schema'
import { DrizzleDecisionWorkflowRepository } from './decision-workflow-repository'
import type { PlatformDatabase } from './platform-database'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { verifyReadonlySupplyChainProof } from '../readonly-supply-chain-proof'

export class DrizzleDecisionAnalysisJobRepository implements DecisionAnalysisJobRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async listRunnable(
    scope: EnterpriseScope,
    input: Parameters<DecisionAnalysisJobRepository['listRunnable']>[1],
  ) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(input.requestedBy)
    assertEnterpriseTimestamp(input.at, 'at')
    if (input.afterJobId !== undefined) assertEnterpriseUuid(input.afterJobId, 'afterJobId')
    if (
      scope.dataMode !== 'demo' ||
      !Number.isSafeInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 20
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = await this.database.execute(
      sql`select w.id from enterprise_workflow_records w join enterprise_workflow_revisions r on (r.organization_id,r.data_mode,r.entity_id,r.id)=(w.organization_id,w.data_mode,w.id,w.current_revision_id) where w.organization_id=${scope.organizationId}::uuid and w.data_mode='demo' and w.kind='analysis_job' and r.schema_version=2 and r.payload->'fields'->>'requestedBy'=${input.requestedBy} and r.payload->'fields'->>'state' in ('queued','running') and (r.payload->'fields'->>'availableAt')::timestamptz<=${input.at}::timestamptz and ((r.payload->'fields'->>'leaseUntil') is null or (r.payload->'fields'->>'leaseUntil')::timestamptz<=${input.at}::timestamptz) ${input.afterJobId === undefined ? sql`` : sql`and w.id>${input.afterJobId}::uuid`} order by w.id limit ${input.limit}`,
    )
    const ids = rows.rows.map((row) => String(row.id))
    for (const id of ids) assertEnterpriseUuid(id)
    return ids
  }
  async latest(
    scope: EnterpriseScope,
    input: Parameters<DecisionAnalysisJobRepository['latest']>[1],
  ) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(input.caseId)
    if (input.analysisKind === 'supply_chain_comparison') {
      if (input.evaluationRunId !== null || !input.caseRevisionId)
        throw new PlatformError('MALFORMED_REQUEST')
      assertEnterpriseUuid(input.caseRevisionId)
      const rows = await this.database.execute(
        sql`select w.id from enterprise_workflow_records w join enterprise_workflow_revisions r on (r.organization_id,r.data_mode,r.entity_id,r.id)=(w.organization_id,w.data_mode,w.id,w.current_revision_id) where w.organization_id=${scope.organizationId}::uuid and w.data_mode=${scope.dataMode} and w.kind='analysis_job' and r.schema_version=2 and r.evaluation_run_id is null and r.case_revision_id=${input.caseRevisionId}::uuid and r.payload->'fields'->'input'->>'format'='token-supply-chain-draft' and r.payload->'fields'->'input'->>'caseId'=${input.caseId} and r.payload->'fields'->'input'->>'analysisKind'='supply_chain_comparison' order by w.created_at desc,w.id desc limit 1`,
      )
      return rows.rows[0] ? String(rows.rows[0].id) : null
    }
    if (input.evaluationRunId === null) throw new PlatformError('MALFORMED_REQUEST')
    assertEnterpriseUuid(input.evaluationRunId)
    const rows = await this.database.execute(
      sql`select w.id from enterprise_workflow_records w join enterprise_workflow_revisions r on (r.organization_id,r.data_mode,r.entity_id,r.id)=(w.organization_id,w.data_mode,w.id,w.current_revision_id) where w.organization_id=${scope.organizationId}::uuid and w.data_mode=${scope.dataMode} and w.kind='analysis_job' and r.schema_version=2 and r.evaluation_run_id=${input.evaluationRunId}::uuid and r.payload->'fields'->'input'->>'caseId'=${input.caseId} and r.payload->'fields'->'input'->>'analysisKind'=${input.analysisKind} order by w.created_at desc,w.id desc limit 1`,
    )
    return rows.rows[0] ? String(rows.rows[0].id) : null
  }
  async getResult(scope: EnterpriseScope, jobId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(jobId)
    const rows = await this.database.execute(
      sql`select * from enterprise_analysis_job_results where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and job_id=${jobId}::uuid`,
    )
    const row = rows.rows[0]
    if (!row) return null
    return memoReadonlyFixedProof(
      this.database,
      'analysis_result',
      { organizationId: scope.organizationId, dataMode: scope.dataMode, jobId, row },
      async () => {
        const result = parseDecisionAnalysisJobResult(row.document)
        if (result.output.analysisKind === 'cost_graphs')
          await reproduceDecisionCostGraphs(result.output.document, new NodeSha256Hasher())
        const revision = await new DrizzleDecisionWorkflowRepository(this.database).getRevision(
          scope,
          String(row.completed_revision_id),
        )
        if (
          !revision ||
          revision.kind !== 'analysis_job' ||
          revision.schemaVersion !== 2 ||
          revision.fields.state !== 'completed' ||
          revision.entityId !== jobId ||
          revision.fields.inputHash !== result.inputHash ||
          revision.fields.input.engineArtifactHash !== result.engineArtifactHash ||
          revision.fields.input.analysisKind !== result.analysisKind ||
          revision.fields.resultRef?.id !== result.id ||
          revision.fields.resultRef.payloadHash !== result.payloadHash ||
          result.organizationId !== scope.organizationId ||
          result.dataMode !== scope.dataMode ||
          result.jobId !== jobId ||
          row.id !== result.id ||
          row.input_hash !== result.inputHash ||
          row.payload_hash !== result.payloadHash ||
          row.created_by !== result.createdBy ||
          new Date(row.created_at as string | Date).toISOString() !== result.createdAt
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (result.output.analysisKind === 'sensitivity')
          await this.reproduceSensitivity(result, revision)
        if (result.output.analysisKind === 'supply_chain_comparison') {
          if (revision.fields.input.analysisKind !== 'supply_chain_comparison')
            throw new PlatformError('INTEGRITY_VIOLATION')
          await verifyReadonlySupplyChainProof(
            this.database,
            revision.fields.input,
            result.output.document,
          )
        }
        return result
      },
    )
  }
  private async reproduceSensitivity(
    result: DecisionAnalysisJobResult,
    revision: DecisionAnalysisJobRevision,
  ) {
    if (result.output.analysisKind !== 'sensitivity') return
    const model = await new DrizzleDecisionAnalysisModelRepository(this.database).getByManifestHash(
      revision,
      revision.fields.input.axisPolicyPin?.modelSourceManifestHash ??
        revision.fields.input.sourceManifestHash,
    )
    if (
      !model ||
      model.selection.evaluationRunId !== revision.evaluationRunId ||
      model.selection.caseRevisionId !== revision.caseRevisionId ||
      canonicalJson(model.model) !==
        canonicalJson(result.output.document.inputManifest.sourceManifest.model) ||
      canonicalJson(model.policy) !== canonicalJson(result.output.document.inputManifest.policy)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (result.output.document.format === 'ai-cost-dashboard/decision-multi-axis-sensitivity') {
      const doc = result.output.document,
        pin = revision.fields.input.axisPolicyPin
      if (
        !pin ||
        doc.inputManifest.parentModelSourceManifestHash !== model.sourceManifestHash ||
        doc.inputManifest.fixedPolicy.evidenceRevisionId !== pin.evidenceRevisionId ||
        doc.inputManifest.fixedPolicy.payloadHash !== pin.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const components = await readFixedDecisionAxisComponents(
        model,
        doc.inputManifest.fixedPolicy,
        {
          costLedgers: new DrizzleCostLedgerRepository(this.database),
          tcaEvaluations: new DrizzleTcaEvaluationRepository(this.database),
        },
      )
      if (
        canonicalJson(components) !== canonicalJson(doc.inputManifest.sourceManifest.componentScope)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const reproduced = await evaluateDecisionMultiAxisAtArtifact(
        doc.engineArtifactHash,
        model,
        doc.inputManifest.fixedPolicy,
        components,
        revision.fields.input.parameters,
        new NodeSha256Hasher(),
      )
      if (canonicalJson(reproduced) !== canonicalJson(doc))
        throw new PlatformError('INTEGRITY_VIOLATION')
      return
    }
    await reproduceDecisionSensitivity(
      result.output.document,
      model.model,
      {
        points: revision.fields.input.parameters.values,
        searchResolution: revision.fields.input.parameters.searchResolution!,
      },
      new NodeSha256Hasher(),
    )
  }
  async insertResult(raw: DecisionAnalysisJobResult, completed: DecisionAnalysisJobRevision) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const result = parseDecisionAnalysisJobResult(raw)
    if (result.output.analysisKind === 'cost_graphs')
      await reproduceDecisionCostGraphs(result.output.document, new NodeSha256Hasher())
    else if (result.output.analysisKind === 'sensitivity')
      await this.reproduceSensitivity(result, completed)
    else {
      if (completed.fields.input.analysisKind !== 'supply_chain_comparison')
        throw new PlatformError('INTEGRITY_VIOLATION')
      await reproduceSupplyChainAtArtifact(
        completed.fields.input,
        result.output.document,
        new NodeSha256Hasher(),
      )
    }
    if (
      completed.fields.state !== 'completed' ||
      completed.entityId !== result.jobId ||
      completed.fields.inputHash !== result.inputHash ||
      completed.fields.resultRef?.id !== result.id ||
      completed.fields.resultRef.payloadHash !== result.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.database.execute(
      sql`insert into enterprise_analysis_job_results(job_id,id,organization_id,data_mode,kind,completed_revision_id,input_hash,payload_hash,document,created_by,created_at) values(${result.jobId}::uuid,${result.id}::uuid,${result.organizationId}::uuid,${result.dataMode},'analysis_job',${completed.id}::uuid,${result.inputHash},${result.payloadHash},${JSON.stringify(result)}::jsonb,${result.createdBy}::uuid,${new Date(result.createdAt)})`,
    )
  }
}
