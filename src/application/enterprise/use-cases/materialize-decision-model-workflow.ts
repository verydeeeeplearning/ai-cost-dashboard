import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'
import { EnterpriseDecisions } from './decisions'
import {
  MaterializeDecisionModelCosts,
  type MaterializeDecisionModelCostsInput,
} from './materialize-decision-model-costs'

export interface MaterializeDecisionModelWorkflowInput extends MaterializeDecisionModelCostsInput {
  readonly expectedCaseRevisionId: string
  readonly logicalCommandId: string
}
interface Dependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly publicObservations?: EnterprisePublicObservationReader
  readonly createDefaultScenario?: Pick<CreateDefaultScenario, 'execute'>
  readonly writer: Pick<MaterializeDecisionModelCosts, 'preview' | 'execute' | 'authorizeReplay'>
}
/** 원래 기준안 TCA는 보존하고 모델 대안 비용만 별도의 고정 평가로 연결합니다. */
export class MaterializeDecisionModelWorkflow {
  constructor(private readonly deps: Dependencies) {}
  private commandKey(input: MaterializeDecisionModelWorkflowInput) {
    return `decision-model-workflow:${input.logicalCommandId}`
  }
  private async commandId(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId)
    assertEnterpriseUuid(input.evaluationRunId)
    assertEnterpriseUuid(input.expectedCaseRevisionId)
    if (
      !input.logicalCommandId ||
      input.logicalCommandId.length > 200 ||
      !/^[a-f0-9]{64}$/.test(input.expectedProjectionHash)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const hash = await this.deps.hasher.sha256Hex(
      canonicalJson({
        action: 'decision.workflow.freeze',
        actor: actor.userId,
        scope: input.scope,
        caseId: input.caseId,
        key: this.commandKey(input),
      }),
    )
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
  }
  private async source(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
    artifactHash?: string,
  ) {
    const decisions = new EnterpriseDecisions(this.deps)
    const source = await decisions.readWorkflowEvaluationInSnapshot(
      context,
      input,
      clock,
      tx,
      'process',
    )
    const manifest = source.document.result.inputManifest
    if (source.caseRevisionId !== input.expectedCaseRevisionId)
      throw new PlatformError('STALE_REVISION')
    if (manifest.comparisonScope.costBasis !== 'period_cost')
      throw new PlatformError('VALIDATION_REQUIRED', 'MODEL_PERIOD_COST_ONLY')
    const baseline = manifest.caseInput.baselineAlternativeRevisionId
    const baselineRefs = manifest.tcaInputs.filter((ref) => ref.alternativeRevisionId === baseline)
    if (baselineRefs.length === 0)
      throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_TCA_UNAVAILABLE')
    let selectedBaselineCount = 0
    for (const ref of baselineRefs) {
      const boundary = await tx.costLedgers.getBoundaryRevision(input.scope, ref.boundaryRevisionId)
      if (!boundary || boundary.payloadHash !== ref.boundaryHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (boundary.recognitionBasis === 'period_cost') selectedBaselineCount++
    }
    if (selectedBaselineCount !== 1)
      throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_TCA_UNAVAILABLE')
    await this.deps.writer.authorizeReplay(context, input, tx, artifactHash)
    const projection = await this.deps.writer.preview(context, input, tx, artifactHash)
    if (
      projection.projectionHash !== input.expectedProjectionHash ||
      projection.sourceEvaluation.id !== source.id ||
      projection.sourceEvaluation.fingerprint !== source.document.fingerprint ||
      projection.case.revisionId !== source.caseRevisionId
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    return { decisions, source, projection, baseline, baselineRefs }
  }
  private async validateExisting(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
    existing: StoredDecisionWorkflowEvaluation,
    fixed: Awaited<ReturnType<MaterializeDecisionModelWorkflow['source']>>,
  ) {
    if (existing.caseRevisionId !== input.expectedCaseRevisionId)
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    const refs = existing.document.result.inputManifest.tcaInputs
    const baselineRefs = refs.filter((ref) => ref.alternativeRevisionId === fixed.baseline)
    if (canonicalJson(baselineRefs) !== canonicalJson(fixed.baselineRefs))
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    const candidates = refs.filter((ref) => ref.alternativeRevisionId !== fixed.baseline)
    const expected = fixed.projection.alternatives.filter(
      (a) => a.alternativeRevisionId !== fixed.baseline && a.eligibleForMaterialization,
    )
    if (
      !candidates.length ||
      canonicalJson(candidates.map((r) => r.alternativeRevisionId).sort()) !==
        canonicalJson(expected.map((r) => r.alternativeRevisionId).sort())
    )
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    for (const ref of candidates) {
      const tca = await tx.tcaEvaluations.getById(input.scope, ref.runId)
      const ledger = tca
        ? await tx.costLedgers.getLedgerRevision(
            input.scope,
            tca.document.inputManifest.ledgerRevisionId,
          )
        : null
      const alternative = expected.find(
        (a) => a.alternativeRevisionId === ref.alternativeRevisionId,
      )!
      if (
        !ledger ||
        !ledger.lines.length ||
        ledger.lines.some(
          (line) =>
            !line.sourceDecisionModel ||
            line.sourceDecisionModel.sourceEvaluation.id !== input.evaluationRunId ||
            line.sourceDecisionModel.model.sourceManifestHash !== input.modelSourceManifestHash ||
            line.sourceDecisionModel.alternativeRevisionId !== ref.alternativeRevisionId ||
            line.sourceDecisionModel.projectionHash !== alternative.projectionHash,
        )
      )
        throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    }
    return fixed.decisions.readWorkflowEvaluationInSnapshot(
      context,
      { ...input, evaluationRunId: existing.id },
      clock,
      tx,
      'process',
    )
  }
  private async prepare(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
  ) {
    const id = await this.commandId(context, input, tx)
    const existing = await tx.evaluations.getWorkflowById(input.scope, id)
    let artifactHash: string | undefined
    if (existing) {
      // 저장 원장을 해석하기 전에 동일 snapshot에서 현재 처리 권한과 고정 평가를 검증합니다.
      await new EnterpriseDecisions(this.deps).readWorkflowEvaluationInSnapshot(
        context,
        { ...input, evaluationRunId: existing.id },
        clock,
        tx,
        'process',
      )
      const manifest = existing.document.result.inputManifest
      const candidates = manifest.tcaInputs.filter(
        (ref) => ref.alternativeRevisionId !== manifest.caseInput.baselineAlternativeRevisionId,
      )
      if (!candidates.length) throw new PlatformError('INTEGRITY_VIOLATION')
      for (const ref of candidates) {
        const tca = await tx.tcaEvaluations.getById(input.scope, ref.runId)
        const ledger = tca
          ? await tx.costLedgers.getLedgerRevision(
              input.scope,
              tca.document.inputManifest.ledgerRevisionId,
            )
          : null
        if (!ledger?.lines.length) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const line of ledger.lines) {
          const hash = line.sourceDecisionModel?.analysisEngineArtifactHash
          if (!hash || (artifactHash !== undefined && artifactHash !== hash))
            throw new PlatformError('INTEGRITY_VIOLATION')
          artifactHash = hash
        }
      }
    }
    const fixed = await this.source(context, input, clock, tx, artifactHash)
    const checked = existing
      ? await this.validateExisting(context, input, clock, tx, existing, fixed)
      : null
    return { fixed, existing: checked }
  }
  async authorizeReplay(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    const prepared = await this.prepare(context, input, clock, tx)
    if (!prepared.existing) throw new PlatformError('NOT_FOUND')
    return prepared.existing
  }
  async execute(
    context: RequestContext,
    input: MaterializeDecisionModelWorkflowInput,
    clock: Clock,
    transaction?: EnterpriseTransactionalPorts,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const { existing, fixed } = await this.prepare(context, input, clock, tx)
      if (existing) return existing
      const identity = await tx.cases.getById(input.scope, input.caseId)
      if (!identity) throw new PlatformError('NOT_FOUND')
      if (identity.archivedAt !== null) throw new PlatformError('VALIDATION_REQUIRED')
      if (identity.currentRevisionId !== input.expectedCaseRevisionId)
        throw new PlatformError('STALE_REVISION')
      if (!this.deps.createDefaultScenario) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const base = await this.deps.createDefaultScenario.execute()
      if (!base.ok) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      // 변경 route의 4xx 응답 저장 경로에서도 이미 시작한 원장·TCA는 전체 롤백합니다.
      try {
        const written = await this.deps.writer.execute(context, input, tx)
        const tca = new TcaEvaluations({ ...this.deps, currentAccess: tx.currentAccess })
        const refs: { alternativeRevisionId: string; runId: string; fingerprint: string }[] =
          fixed.baselineRefs.map(({ alternativeRevisionId, runId, fingerprint }) => ({
            alternativeRevisionId,
            runId,
            fingerprint,
          }))
        for (const alternative of written.alternatives) {
          if (
            alternative.alternativeRevisionId === fixed.baseline ||
            alternative.status !== 'materialized'
          )
            continue
          if (
            !alternative.boundaryRevisionId ||
            !alternative.boundaryHash ||
            !alternative.ledgerRevisionId ||
            !alternative.ledgerHash
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          const scenario = {
            ...base.value,
            schemaVersion: 7 as const,
            tca: {
              ...input.scope,
              boundaryRevisionId: alternative.boundaryRevisionId,
              boundaryHash: alternative.boundaryHash,
              ledgerRevisionId: alternative.ledgerRevisionId,
              ledgerHash: alternative.ledgerHash,
              policyVersion: 'tca-recognition/1' as const,
              outcomeDefinitionRevisionId:
                fixed.source.document.result.inputManifest.caseInput.outcomeDefinitionRevisionId,
              outcome: { status: 'unknown' as const, reasonCode: 'MODEL_OUTCOME_UNCONFIRMED' },
            },
          }
          const preview = await tca.preview(context, scenario, tx)
          const record = await tca.freeze(
            context,
            { scenario, previewFingerprint: preview.fingerprint },
            tx,
          )
          refs.push({
            alternativeRevisionId: alternative.alternativeRevisionId,
            runId: record.id,
            fingerprint: record.document.fingerprint,
          })
        }
        if (refs.length === fixed.baselineRefs.length)
          throw new PlatformError('VALIDATION_REQUIRED', 'MODEL_CANDIDATE_COSTS_UNAVAILABLE')
        const command = {
          scope: input.scope,
          caseId: input.caseId,
          expectedCaseRevisionId: input.expectedCaseRevisionId,
          logicalCommandId: this.commandKey(input),
          tcaEvaluations: refs,
        }
        const preview = await fixed.decisions.previewWorkflow(context, command, clock, tx)
        const result = await fixed.decisions.freezeWorkflow(
          context,
          { ...command, previewFingerprint: preview.previewFingerprint },
          clock,
          tx,
        )
        await this.deps.writer.authorizeReplay(context, input, tx)
        await fixed.decisions.readWorkflowEvaluationInSnapshot(
          context,
          { ...input, evaluationRunId: result.id },
          clock,
          tx,
          'process',
        )
        return result
      } catch (error) {
        throw Object.assign(new PlatformError('INTEGRITY_VIOLATION'), { cause: error })
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
