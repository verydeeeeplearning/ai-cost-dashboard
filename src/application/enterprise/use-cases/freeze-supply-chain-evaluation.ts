import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseCapabilities } from '../capabilities'
import type { EnterpriseTransactionalPorts } from '../ports/enterprise-unit-of-work'
import type { DecisionAnalysisInputResolver } from '../ports/decision-analysis-executor'
import type { DecisionAnalysisJobs } from './run-decision-analysis-job'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { assertWorkloadHash } from '@/domain/enterprise/workload-result-binding'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  StoredSupplyChainEvaluation,
  SupplyChainEvaluationDocument,
} from '../dtos/supply-chain-evaluation'

export interface FreezeSupplyChainEvaluationInput {
  readonly scope: EnterpriseScope
  readonly contractVersion: 'token-supply-chain/1'
  readonly caseId: string
  readonly expectedCaseRevisionId: string
  readonly completedJobId: string
  readonly expectedInputHash: string
  readonly expectedResultHash: string
  readonly expectedProjectionHash: string
  readonly expectedSourceManifestHash: string
  readonly logicalCommandId: string
}

export class FreezeSupplyChainEvaluation {
  constructor(
    private readonly deps: {
      readonly hasher: Hasher
      readonly capabilities: EnterpriseCapabilities
      readonly jobs: Pick<DecisionAnalysisJobs, 'readInSnapshot'>
      readonly resolver: Pick<DecisionAnalysisInputResolver, 'requireAccess'>
    },
  ) {}
  async execute(
    context: RequestContext,
    input: FreezeSupplyChainEvaluationInput,
    tx: EnterpriseTransactionalPorts,
    replayOnly = false,
  ): Promise<StoredSupplyChainEvaluation> {
    assertEnterpriseScope(input.scope)
    for (const id of [
      input.caseId,
      input.expectedCaseRevisionId,
      input.completedJobId,
      input.logicalCommandId,
    ])
      assertEnterpriseUuid(id)
    for (const field of [
      'expectedInputHash',
      'expectedResultHash',
      'expectedProjectionHash',
      'expectedSourceManifestHash',
    ] as const)
      assertWorkloadHash(input[field], field)
    if (input.contractVersion !== 'token-supply-chain/1')
      throw new PlatformError('MALFORMED_REQUEST')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    if (!tx.evaluations.getSupplyChainById || !tx.evaluations.insertSupplyChain)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const job = await this.deps.jobs.readInSnapshot(context, input.scope, input.completedJobId, tx)
    if (
      job.state !== 'completed' ||
      job.input.analysisKind !== 'supply_chain_comparison' ||
      job.result?.version !== 2 ||
      job.result.analysisKind !== 'supply_chain_comparison'
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const result = job.result,
      fixed = job.input,
      comparison = result.output.document
    if (
      job.jobId !== input.completedJobId ||
      result.jobId !== job.jobId ||
      fixed.caseId !== input.caseId ||
      fixed.caseRevisionId !== input.expectedCaseRevisionId ||
      fixed.organizationId !== input.scope.organizationId ||
      fixed.dataMode !== input.scope.dataMode ||
      result.inputHash !== job.inputHash ||
      result.engineArtifactHash !== fixed.engineArtifactHash ||
      comparison.context.caseRevisionId !== fixed.caseRevisionId ||
      input.expectedInputHash !== job.inputHash ||
      input.expectedResultHash !== result.resultHash ||
      input.expectedProjectionHash !== comparison.projectionHash ||
      input.expectedSourceManifestHash !== comparison.sourceManifestHash ||
      fixed.sourceManifestHash !== comparison.sourceManifestHash
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    await this.deps.resolver.requireAccess(context, fixed, tx, 'process')
    const sha = (value: unknown) => this.deps.hasher.sha256Hex(canonicalJson(value))
    const key = await sha({
      action: 'decision.supply-chain.freeze',
      actor: actor.userId,
      scope: input.scope,
      caseId: input.caseId,
      key: input.logicalCommandId,
    })
    const id = `${key.slice(0, 8)}-${key.slice(8, 12)}-8${key.slice(13, 16)}-8${key.slice(17, 20)}-${key.slice(20, 32)}`
    const existing = await tx.evaluations.getSupplyChainById(input.scope, id)
    if (existing) {
      const receipt = existing.document.inputManifest.receipt
      if (
        existing.caseRevisionId !== fixed.caseRevisionId ||
        receipt.jobId !== job.jobId ||
        receipt.inputHash !== job.inputHash ||
        receipt.resultPayloadHash !== result.payloadHash ||
        receipt.resultHash !== result.resultHash ||
        receipt.projectionHash !== comparison.projectionHash ||
        receipt.sourceManifestHash !== comparison.sourceManifestHash
      )
        throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      return existing
    }
    if (replayOnly) throw new PlatformError('NOT_FOUND')
    const current = await tx.cases.getById(input.scope, input.caseId)
    if (
      !current ||
      current.archivedAt !== null ||
      current.currentRevisionId !== fixed.caseRevisionId
    )
      throw new PlatformError('STALE_REVISION')
    const inputManifest: SupplyChainEvaluationDocument['inputManifest'] = {
      input: fixed,
      receipt: {
        jobId: job.jobId,
        resultId: result.id,
        resultPayloadHash: result.payloadHash,
        inputHash: job.inputHash,
        resultHash: result.resultHash,
        projectionHash: comparison.projectionHash,
        sourceManifestHash: comparison.sourceManifestHash,
        engineArtifactHash: result.engineArtifactHash,
      },
    }
    const inputManifestHash = await sha(inputManifest),
      resultHash = await sha(comparison)
    const document: SupplyChainEvaluationDocument = {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: fixed.engineArtifactHash,
      inputManifest,
      inputManifestHash,
      resultHash,
      fingerprint: await sha({
        engineVersion: 'token-supply-chain/1',
        inputManifestHash,
        resultHash,
      }),
      reviewOnly: comparison.rows.some((row) => !row.executionEligible),
      result: comparison,
    }
    const stored: StoredSupplyChainEvaluation = {
      ...input.scope,
      id,
      caseRevisionId: fixed.caseRevisionId,
      document,
      createdAt: context.now.toISOString(),
      createdBy: actor.userId,
    }
    await tx.evaluations.insertSupplyChain(stored)
    await this.deps.resolver.requireAccess(context, fixed, tx, 'process')
    await recordAuditEvent(
      context,
      {
        organizationId: input.scope.organizationId,
        action: 'enterprise.decision_evaluated',
        targetId: id,
        details: {
          runId: id,
          inputHash: document.inputManifestHash,
          resultHash: document.resultHash,
          schemaVersion: 1,
          restrictionCodes: document.reviewOnly ? ['REVIEW_ONLY'] : [],
        },
      },
      tx.audit,
    )
    return stored
  }
  authorizeReplay(
    context: RequestContext,
    input: FreezeSupplyChainEvaluationInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    return this.execute(context, input, tx, true)
  }
}
