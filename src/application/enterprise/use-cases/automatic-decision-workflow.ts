import type { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { TcaEvaluations } from '@/application/tca/evaluations'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseCapabilities } from '../capabilities'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import { EnterpriseDecisions } from './decisions'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import { calculateDecisionServiceCosts } from '../decision-service-costs'
import { MaterializeDecisionServiceCosts } from './materialize-decision-service-costs'

export interface AutomaticDecisionWorkflowDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly publicObservations?: EnterprisePublicObservationReader
  readonly createDefaultScenario?: Pick<CreateDefaultScenario, 'execute'>
}
export interface AutomaticDecisionWorkflowInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly expectedCaseRevisionId: string
  readonly logicalCommandId: string
  readonly tcaEvaluations: Parameters<EnterpriseDecisions['previewWorkflow']>[1]['tcaEvaluations']
}

export class AutomaticDecisionWorkflow {
  constructor(private readonly deps: AutomaticDecisionWorkflowDependencies) {}
  private async storedId(
    context: RequestContext,
    input: AutomaticDecisionWorkflowInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const hash = await this.deps.hasher.sha256Hex(
      canonicalJson({
        action: 'decision.workflow.automatic',
        actor: actor.userId,
        scope: input.scope,
        caseId: input.caseId,
        key: input.logicalCommandId,
      }),
    )
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
  }
  async authorizeReplay(
    context: RequestContext,
    input: AutomaticDecisionWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId)
    assertEnterpriseUuid(input.expectedCaseRevisionId)
    if (!input.logicalCommandId || input.tcaEvaluations.length > 99)
      throw new PlatformError('MALFORMED_REQUEST')
    for (const ref of input.tcaEvaluations) {
      assertEnterpriseUuid(ref.alternativeRevisionId)
      assertEnterpriseUuid(ref.runId)
      if (!/^[a-f0-9]{64}$/.test(ref.fingerprint)) throw new PlatformError('MALFORMED_REQUEST')
    }
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const existing = await tx.evaluations.getWorkflowById(
      input.scope,
      await this.storedId(context, input, tx),
    )
    if (!existing) return null
    const baseline = existing.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
    const storedRefs = existing.document.result.inputManifest.tcaInputs
      .filter((ref) => ref.alternativeRevisionId !== baseline)
      .map(({ alternativeRevisionId, runId, fingerprint }) => ({
        alternativeRevisionId,
        runId,
        fingerprint,
      }))
    const keys = (refs: typeof input.tcaEvaluations) =>
      refs.map((ref) => `${ref.alternativeRevisionId}:${ref.runId}:${ref.fingerprint}`).sort()
    if (
      existing.caseRevisionId !== input.expectedCaseRevisionId ||
      canonicalJson(keys(storedRefs)) !== canonicalJson(keys(input.tcaEvaluations))
    )
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    await new EnterpriseDecisions(this.deps).authorizeWorkflowReplay(
      context,
      { ...input, tcaEvaluations: existing.document.result.inputManifest.tcaInputs },
      clock,
      tx,
    )
    return existing
  }
  async execute(
    context: RequestContext,
    input: AutomaticDecisionWorkflowInput,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
  ) {
    const existing = await this.authorizeReplay(context, input, clock, tx)
    if (existing) return existing
    const identity = await tx.cases.getById(input.scope, input.caseId)
    if (!identity) throw new PlatformError('NOT_FOUND')
    if (identity.archivedAt !== null) throw new PlatformError('VALIDATION_REQUIRED')
    if (identity.currentRevisionId !== input.expectedCaseRevisionId)
      throw new PlatformError('STALE_REVISION')
    const revision = await tx.cases.getRevision(input.scope, input.expectedCaseRevisionId)
    if (!revision || revision.entityId !== input.caseId) throw new PlatformError('NOT_FOUND')
    const alternatives = await tx.cases.listAlternativeRevisions(input.scope, revision.id)
    const baseline = alternatives.find((row) => row.id === revision.baselineAlternativeRevisionId)
    const target = revision.targets.length === 1 ? revision.targets[0] : undefined
    if (
      !baseline ||
      baseline.changeType !== 'status_quo' ||
      !sameEnterprisePeriod(baseline.period, revision.period) ||
      baseline.currency !== revision.currency ||
      alternatives.length < 2 ||
      !target ||
      target.type !== 'service' ||
      !['cash', 'period_cost'].includes(revision.costBasis)
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    if (
      input.tcaEvaluations.some(
        (ref) =>
          ref.alternativeRevisionId === baseline.id ||
          !alternatives.some((row) => row.id === ref.alternativeRevisionId),
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    await new EnterpriseDecisions(this.deps).previewWorkflow(context, input, clock, tx)
    if (!this.deps.createDefaultScenario) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const base = await this.deps.createDefaultScenario.execute()
    if (!base.ok) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const selection = {
      scope: input.scope,
      serviceId: target.serviceId,
      period: revision.period,
      currency: revision.currency,
      recognitionBasis:
        revision.costBasis === 'cash' ? ('nominal_cash' as const) : ('period_cost' as const),
    }
    const sources = await new ReadDecisionServiceInputs(this.deps).execute(
      context,
      { ...selection, periodBasis: revision.costBasis === 'cash' ? 'cash' : 'service' },
      tx,
    )
    if (sources.service.revisionId !== target.serviceRevisionId)
      throw new PlatformError('STALE_REVISION')
    const draft = await calculateDecisionServiceCosts(
      sources,
      { currency: selection.currency, recognitionBasis: selection.recognitionBasis },
      context,
      this.deps.hasher,
    )
    if (draft.ledger.lines.length === 0) throw new PlatformError('VALIDATION_REQUIRED')
    // 원장 이후 실패는 변경 route의 4xx 저장 경로를 타지 않고 명령 전체를 롤백합니다.
    try {
      const ledger = await new MaterializeDecisionServiceCosts(this.deps).execute(
        context,
        { ...selection, expectedInputHash: draft.view.inputHash },
        tx,
      )
      const scenario = {
        ...base.value,
        schemaVersion: 7 as const,
        tca: {
          ...input.scope,
          boundaryRevisionId: ledger.boundaryRevisionId,
          boundaryHash: ledger.boundaryHash,
          ledgerRevisionId: ledger.ledgerRevisionId,
          ledgerHash: ledger.ledgerHash,
          policyVersion: 'tca-recognition/1' as const,
          outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
          outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
        },
      }
      const tca = new TcaEvaluations({ ...this.deps, currentAccess: tx.currentAccess })
      const preview = await tca.preview(context, scenario, tx)
      const fixed = await tca.freeze(
        context,
        { scenario, previewFingerprint: preview.fingerprint },
        tx,
      )
      const command = {
        ...input,
        tcaEvaluations: [
          ...input.tcaEvaluations,
          {
            alternativeRevisionId: baseline.id,
            runId: fixed.id,
            fingerprint: fixed.document.fingerprint,
          },
        ],
      }
      const decisions = new EnterpriseDecisions(this.deps)
      const compared = await decisions.previewWorkflow(context, command, clock, tx)
      return await decisions.freezeWorkflow(
        context,
        { ...command, commandOrigin: 'automatic', previewFingerprint: compared.previewFingerprint },
        clock,
        tx,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
}
