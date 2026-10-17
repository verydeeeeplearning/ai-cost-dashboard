import 'server-only'
import type { EnterpriseReviewReader } from '@/application/enterprise/ports/enterprise-review-reader'
import { requireEvidenceReferenceAccess } from '@/application/enterprise/evidence-reference-access'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { DecisionApplicationCoverageReader } from '@/application/enterprise/ports/decision-application-coverages'
import type { DecisionFollowupSourceReader } from '@/application/enterprise/ports/decision-followup-comparisons'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
} from '@/application/enterprise/dtos/decision-followup-comparison'
import type { DecisionFollowupSamplePin } from '@/application/enterprise/dtos/decision-followup-sample'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import type {
  DecisionFollowupDataset,
  DecisionFollowupBasis,
} from '@/domain/enterprise/decision-followup-comparison'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import type { ActualCostObservation, ScopedCost } from '@/domain/enterprise/actuals-comparison'

const present = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new PlatformError('NOT_FOUND')
  return value
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** 고정 원천의 판독은 기존 권리·평가·TCA 포트를 같은 DB snapshot에서 재사용합니다. */
export class DrizzleDecisionFollowupSourceReader implements DecisionFollowupSourceReader {
  constructor(
    private readonly deps: {
      native: ObservationReadPorts
      coverages: DecisionApplicationCoverageReader
      decisions: Pick<EnterpriseDecisions, 'readDecisionEvaluationInSnapshot'> &
        Partial<Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>>
      reports: Pick<EnterpriseReviewReader, 'getFixed' | 'requireSourceUses'>
      hasher: Hasher
    },
  ) {}
  private async dataset(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string | null,
    serviceId: string,
    purpose: 'read' | 'process' | 'internal_report',
    pins: DecisionFollowupSamplePin[],
  ): Promise<DecisionFollowupDataset | null> {
    if (id === null) return null
    const tx = this.deps.native,
      dataset = present(await tx.measurements.getDatasetRevision(scope, id))
    if (!same(dataset.serviceId, serviceId)) throw new PlatformError('NOT_FOUND')
    await tx.observationReferences.require(scope, serviceId, 'target_revision', id, c, purpose)
    const definition = present(
      await tx.measurements.getOutcomeDefinition(scope, dataset.definitionRevisionId),
    )
    pins.push(
      { id: dataset.id, payloadHash: dataset.payloadHash, kind: 'measurement_dataset' },
      { id: definition.id, payloadHash: definition.payloadHash, kind: 'outcome_definition' },
    )
    return { dataset, definition }
  }
  private async ledger(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string | null,
    serviceId: string,
    purpose: 'read' | 'process' | 'internal_report',
    pins: DecisionFollowupSamplePin[],
  ) {
    if (id === null) return null
    const tx = this.deps.native,
      ledger = present(await tx.costLedgers.getLedgerRevision(scope, id))
    const boundary = present(
      await tx.costLedgers.getBoundaryRevision(scope, ledger.boundaryRevisionId),
    )
    if (boundary.target.type !== 'service' || !same(boundary.target.serviceId, serviceId))
      throw new PlatformError('NOT_FOUND')
    if (purpose === 'internal_report')
      await requireTcaLedgerReadAccess(tx, c, boundary, ledger, this.deps.hasher, purpose)
    else await requireTcaEvidenceAccess(tx, c, boundary, ledger.lines, purpose)
    await tx.costLedgers.validateEconomicEvents?.(ledger)
    const evaluated = evaluateCostLedger(boundary, ledger)
    pins.push(
      { id: ledger.id, payloadHash: ledger.payloadHash, kind: 'cost_ledger' },
      { id: boundary.id, payloadHash: boundary.payloadHash, kind: 'cost_boundary' },
    )
    const scopeKey = `tca:${await this.deps.hasher.sha256Hex(canonicalJson({ taxonomyVersion: boundary.taxonomyVersion, taxPolicy: boundary.taxPolicy, fxPolicyRevisionId: boundary.fxPolicyRevisionId, allocationPolicyRevisionId: boundary.allocationPolicyRevisionId, categoryScope: boundary.categoryScope }))}`
    const basis = {
      ...scope,
      serviceId,
      period: boundary.period,
      currency: boundary.reportingCurrency,
      recognitionBasis:
        boundary.recognitionBasis === 'nominal_cash' ? ('cash' as const) : ('period_cost' as const),
      scopeKey,
    }
    const cost: ScopedCost | null =
      evaluated.total.status === 'calculated'
        ? {
            ...basis,
            amount: evaluated.total.value.amount.toString(),
            complete: evaluated.completeness.status === 'complete',
          }
        : null
    const actuals: ActualCostObservation[] = evaluated.rows
      .filter((row) => row.includedInTotal && row.cost.status === 'calculated')
      .map((row) => ({
        ...basis,
        amount: row.cost.status === 'calculated' ? row.cost.value.amount.toString() : '',
        complete: evaluated.completeness.status === 'complete',
        economicEventId: row.economicEventId,
        representation: 'reported_cost',
      }))
    const actualPins: DecisionFollowupSamplePin[] = [
      { id: ledger.id, payloadHash: ledger.payloadHash, kind: 'cost_ledger' },
    ]
    const times: string[] = []
    let allObserved = actuals.length > 0
    for (const row of evaluated.rows.filter((row) => row.includedInTotal)) {
      const line = ledger.lines.find((line) => line.id === row.lineRevisionId)
      if (!line?.sourceDecisionFact || !tx.facts) {
        allObserved = false
        continue
      }
      const pin = line.sourceDecisionFact.fact
      const stored = present(await tx.facts.getFact(scope, pin.sourceId, pin))
      if (!same(stored.id, pin.recordId) || stored.fact.payloadHash !== pin.payloadHash)
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (stored.fact.operation === 'cancel') {
        allObserved = false
        continue
      }
      times.push(stored.fact.observedAt)
      actualPins.push({ id: stored.id, payloadHash: pin.payloadHash, kind: 'decision_fact' })
    }
    pins.push(...actualPins.slice(1))
    return {
      basis,
      cost,
      actuals,
      actualPins:
        allObserved && actualPins.some((pin) => pin.kind === 'decision_fact')
          ? actualPins.filter((pin) => pin.kind === 'decision_fact')
          : actualPins,
      observedAt:
        allObserved && times.length > 0
          ? times.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b))
          : null,
    }
  }
  async hydrate(
    c: RequestContext,
    selection: CreateDecisionFollowupComparison,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const tx = this.deps.native,
      scope = { organizationId: selection.organizationId, dataMode: selection.dataMode }
    const decision = present(
      await tx.evaluations.getDecisionRecord(scope, selection.decisionRecordId),
    )
    const caseRevision = present(await tx.cases.getRevision(scope, decision.caseRevisionId))
    if (
      decision.selectionType !== 'select' ||
      !decision.selectedAlternativeRevisionId ||
      !same(caseRevision.entityId, selection.caseId) ||
      !same(decision.evaluationRunId, selection.evaluationRunId)
    )
      throw new PlatformError('NOT_FOUND')
    const supplyChain = decision.evaluationContractVersion === 'token-supply-chain/1'
    if (supplyChain && !this.deps.decisions.readSupplyChainEvaluationInSnapshot)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const supplyEvaluation = supplyChain
      ? await this.deps.decisions.readSupplyChainEvaluationInSnapshot!(
          c,
          { scope, caseId: selection.caseId, evaluationRunId: selection.evaluationRunId },
          tx,
          purpose === 'process' ? 'process' : 'read',
        )
      : null
    const legacyEvaluation = supplyChain
      ? null
      : await this.deps.decisions.readDecisionEvaluationInSnapshot(
          c,
          { scope, caseId: selection.caseId, evaluationRunId: selection.evaluationRunId },
          tx,
          purpose === 'process' ? 'process' : 'read',
        )
    const evaluation = supplyEvaluation ?? legacyEvaluation!
    if (purpose === 'internal_report' && !supplyChain) {
      const packet = present(
        await this.deps.reports.getFixed(scope, 'decision', selection.evaluationRunId),
      )
      await this.deps.reports.requireSourceUses(
        packet,
        ['read', 'internal_report'],
        c.now.toISOString(),
        c,
      )
    }
    if (
      evaluation.document.fingerprint !== selection.evaluationFingerprint ||
      !same(evaluation.caseRevisionId, caseRevision.id)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const plan = present(await tx.workflow?.getRevision(scope, selection.executionPlanRevisionId))
    if (
      plan.kind !== 'execution_plan' ||
      !same(plan.decisionRecordId ?? '', decision.id) ||
      !same(plan.caseRevisionId ?? '', caseRevision.id) ||
      !plan.fields.observationRevisionIds.some((id) =>
        same(id, selection.executionObservationRevisionId),
      )
    )
      throw new PlatformError('NOT_FOUND')
    const observation = present(
      await tx.observations.getRevision(
        scope,
        'execution_observation',
        selection.executionObservationRevisionId,
      ),
    )
    if (
      observation.recordKind !== 'execution_observation' ||
      !same(observation.executionPlanId, plan.entityId) ||
      !same(observation.decisionRecordId, decision.id)
    )
      throw new PlatformError('NOT_FOUND')
    const serviceId = observation.serviceId
    if (
      !caseRevision.targets.some(
        (target) => target.type === 'service' && same(target.serviceId, serviceId),
      )
    )
      throw new PlatformError('NOT_FOUND')
    const references: EnterpriseDataReference[] = [
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'project' },
    ]
    const pins: DecisionFollowupSamplePin[] = [
      {
        id: evaluation.id,
        payloadHash: evaluation.document.fingerprint,
        kind: 'decision_evaluation',
      },
      { id: caseRevision.id, payloadHash: caseRevision.payloadHash, kind: 'decision_case' },
      { id: plan.id, payloadHash: plan.payloadHash, kind: 'execution_plan' },
      { id: observation.id, payloadHash: observation.payloadHash, kind: 'execution_observation' },
    ]
    const coverage =
      selection.applicationCoverageRevisionId === null
        ? null
        : present(await this.deps.coverages.getById(scope, selection.applicationCoverageRevisionId))
    if (coverage) {
      assertSameEnterpriseScope(scope, coverage)
      if (
        !same(coverage.caseId, selection.caseId) ||
        !same(coverage.decisionRecordId, decision.id) ||
        !same(coverage.serviceId, serviceId) ||
        !same(coverage.executionPlanRevisionId, plan.id) ||
        !same(coverage.executionObservationRevisionId, observation.id) ||
        coverage.actualAppliedAt !== observation.occurredAt
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      pins.push(
        { id: coverage.id, payloadHash: coverage.payloadHash, kind: 'application_coverage' },
        {
          id: coverage.sourceFactRevisionId,
          payloadHash: coverage.sourceFactPayloadHash,
          kind: 'decision_fact',
        },
      )
      const captured = present(await tx.facts?.getFact(scope, coverage.sourceId, coverage))
      const fact = captured.fact
      if (
        !same(captured.id, coverage.sourceFactRevisionId) ||
        fact.payloadHash !== coverage.sourceFactPayloadHash ||
        fact.kind !== 'execution' ||
        fact.operation === 'cancel' ||
        fact.data.appliedAt !== coverage.actualAppliedAt
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      await tx.evidence.requireCurrentRights(
        { scope: 'organization' as const, ...scope },
        coverage.rightsSourceRevisionId,
        purpose === 'process'
          ? ['read', 'process']
          : purpose === 'internal_report'
            ? ['read', 'internal_report']
            : ['read'],
        c.now.toISOString(),
      )
    }
    const adjustedOutcome = await this.dataset(
      c,
      scope,
      selection.adjustedOutcomeDatasetRevisionId,
      serviceId,
      purpose,
      pins,
    )
    const actualOutcome = await this.dataset(
      c,
      scope,
      selection.actualOutcomeDatasetRevisionId,
      serviceId,
      purpose,
      pins,
    )
    const adjustedLabor = await this.dataset(
      c,
      scope,
      selection.adjustedLaborDatasetRevisionId,
      serviceId,
      purpose,
      pins,
    )
    const actualLabor = await this.dataset(
      c,
      scope,
      selection.actualLaborDatasetRevisionId,
      serviceId,
      purpose,
      pins,
    )
    const adjustedLedger = await this.ledger(
      c,
      scope,
      selection.adjustedPlanLedgerRevisionId,
      serviceId,
      purpose,
      pins,
    )
    const actualLedger = await this.ledger(
      c,
      scope,
      selection.actualCostLedgerRevisionId,
      serviceId,
      purpose,
      pins,
    )
    let redeployment:
      | import('@/domain/enterprise/decision-followup-redeployment').DecisionFollowupRedeploymentSource
      | null = null
    if (selection.redeploymentPlanRevisionId) {
      const plan = present(
        await tx.operations?.getRevision(scope, selection.redeploymentPlanRevisionId),
      )
      if (plan.kind !== 'redeployment_plan' || plan.serviceId !== serviceId)
        throw new PlatformError('NOT_FOUND')
      const operating = present(await tx.operations?.getRevision(scope, plan.operatingRevisionId))
      if (operating.kind !== 'operating_model') throw new PlatformError('INTEGRITY_VIOLATION')
      references.push(
        ...(await present(tx.operations).validateSources(
          plan,
          purpose === 'process' ? 'process' : 'read',
        )),
      )
      pins.push(
        { id: plan.id, payloadHash: plan.payloadHash, kind: 'redeployment_plan' },
        { id: operating.id, payloadHash: operating.payloadHash, kind: 'operating_model' },
      )
      if (purpose === 'internal_report') {
        for (const record of [plan, operating])
          await requireEvidenceReferenceAccess(
            tx,
            c,
            scope,
            record.evidenceRefs,
            [
              {
                type: 'business_service',
                entityId: record.serviceId,
                revisionId: record.serviceRevisionId,
              },
            ],
            purpose,
          )
      }
      redeployment = { plan, operating }
    }
    if (adjustedLedger || actualLedger)
      references.push({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'billing',
      })
    if (adjustedOutcome || actualOutcome || adjustedLabor || actualLabor)
      references.push({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'measurement',
      })
    const measurement =
      actualOutcome?.dataset ??
      actualLabor?.dataset ??
      adjustedOutcome?.dataset ??
      adjustedLabor?.dataset
    const ledgerBasis = adjustedLedger?.basis ?? actualLedger?.basis
    const basis: DecisionFollowupBasis = {
      ...scope,
      serviceId,
      period: ledgerBasis?.period ?? measurement?.period ?? caseRevision.period,
      currency: ledgerBasis?.currency ?? caseRevision.currency,
      recognitionBasis: ledgerBasis?.recognitionBasis ?? caseRevision.costBasis,
      scopeKey: ledgerBasis?.scopeKey ?? 'tca',
      populationId: measurement?.populationId ?? coverage?.populationId ?? 'unfixed',
      cohortId: measurement?.cohort.cohortId ?? coverage?.cohortId ?? 'unfixed',
      cohortBasis: measurement?.cohort.basis ?? 'period_operational',
      definitionRevisionIds: [
        ...new Set(
          [adjustedOutcome, actualOutcome, adjustedLabor, actualLabor].flatMap((value) =>
            value ? [value.definition.id] : [],
          ),
        ),
      ].sort(),
    }
    const datasetSource = (value: DecisionFollowupDataset | null) => ({
      pins: value
        ? [
            {
              id: value.dataset.id,
              payloadHash: value.dataset.payloadHash,
              kind: 'measurement_dataset',
            },
          ]
        : [],
      observedAt: value?.dataset.cohort.observedUntil ?? null,
    })
    const recognitionBasis = caseRevision.costBasis
    const original = supplyEvaluation
      ? supplyEvaluation.document.result.rows.find((row) =>
          same(row.alternativeRevisionId, decision.selectedAlternativeRevisionId!),
        )?.cost
      : legacyEvaluation!.document.result.alternativeResults.find((row) =>
          same(row.alternativeRevisionId, decision.selectedAlternativeRevisionId!),
        )?.costs[recognitionBasis]
    const originalCost: ScopedCost | null =
      original?.status === 'calculated'
        ? {
            ...scope,
            serviceId,
            period: caseRevision.period,
            currency: original.value.currency,
            recognitionBasis,
            scopeKey: 'fixed-decision-plan',
            amount: original.value.amount,
            complete: true,
          }
        : null
    const input = {
      basis,
      originalPlan: {
        evaluationRunId: selection.evaluationRunId,
        fingerprint: selection.evaluationFingerprint,
        caseRevisionId: caseRevision.id,
        alternativeRevisionId: decision.selectedAlternativeRevisionId,
        period: caseRevision.period,
        cost: originalCost,
      },
      execution: {
        observation,
        planRevisionId: plan.id,
        plannedStart: plan.fields.plannedStart,
        coverage: coverage
          ? {
              actualAppliedAt: coverage.actualAppliedAt,
              appliedCount: coverage.appliedCount,
              targetCount: coverage.targetCount,
              populationId: coverage.populationId,
              cohortId: coverage.cohortId,
              sourceRevisionId: coverage.id,
              sourceHash: coverage.payloadHash,
            }
          : null,
        rollbackAt: null,
      },
      adjustedPlanCost: adjustedLedger?.cost ?? null,
      actualCosts: actualLedger?.actuals ?? [],
      actualCostObservedAt: actualLedger?.observedAt ?? null,
      adjustedOutcome,
      actualOutcome,
      adjustedLabor,
      actualLabor,
      syntheticDependency: true,
      redeployment,
    }
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references,
    })
    return {
      input,
      sourcePins: pins,
      metricSources: {
        cost: {
          pins: actualLedger?.actualPins ?? [],
          observedAt: actualLedger?.observedAt ?? null,
        },
        outcome: datasetSource(actualOutcome),
        labor: datasetSource(actualLabor),
      },
      dataReferences: references,
    }
  }
  async requireCurrentSources(
    c: RequestContext,
    document: DecisionFollowupComparisonDocument,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    await this.hydrate(c, document.selection, purpose)
    const tx = this.deps.native,
      scope = document
    const fixed = present(
      await tx.workflow?.getRevision(scope, document.selection.executionPlanRevisionId),
    )
    const identity = present(await tx.workflow?.getById(scope, fixed.entityId))
    const current = identity.currentRevisionId
      ? present(await tx.workflow?.getRevision(scope, identity.currentRevisionId))
      : fixed
    if (current.kind !== 'execution_plan') throw new PlatformError('INTEGRITY_VIOLATION')
    const restrictions: string[] = []
    for (const id of [
      document.selection.actualOutcomeDatasetRevisionId,
      document.selection.actualLaborDatasetRevisionId,
    ]) {
      if (!id) continue
      const fixed = present(await tx.measurements.getDatasetRevision(scope, id))
      const head = await tx.measurements.currentDataset(scope, fixed.entityId)
      if (!head || head.id !== fixed.id) restrictions.push('ACTUAL_MEASUREMENT_REPLACED')
    }
    if (document.selection.actualCostLedgerRevisionId) {
      const ledger = present(
        await tx.costLedgers.getLedgerRevision(
          scope,
          document.selection.actualCostLedgerRevisionId,
        ),
      )
      const head = await tx.costLedgers.getLedger(scope, ledger.entityId)
      if (!head || head.currentRevisionId !== ledger.id)
        restrictions.push('ACTUAL_COST_LEDGER_REPLACED')
      for (const line of ledger.lines) {
        const pin = line.sourceDecisionFact?.fact
        if (!pin) continue
        const lineage = await tx.facts?.readLineage(scope, pin.sourceId, pin)
        if (
          !lineage ||
          lineage.state !== 'current' ||
          lineage.current?.payloadHash !== pin.payloadHash
        )
          restrictions.push('COST_SOURCE_NOT_CURRENT')
      }
    }
    if (document.selection.redeploymentPlanRevisionId) {
      const plan = present(
        await tx.operations?.getRevision(scope, document.selection.redeploymentPlanRevisionId),
      )
      if (plan.kind !== 'redeployment_plan') throw new PlatformError('INTEGRITY_VIOLATION')
      const planHead = await tx.operations?.getById(scope, plan.entityId)
      if (!planHead || planHead.currentRevisionId !== plan.id)
        restrictions.push('REDEPLOYMENT_PLAN_NOT_CURRENT')
      const operating = present(await tx.operations?.getRevision(scope, plan.operatingRevisionId))
      const operatingHead = await tx.operations?.getById(scope, operating.entityId)
      if (!operatingHead || operatingHead.currentRevisionId !== operating.id)
        restrictions.push('REDEPLOYMENT_OPERATING_NOT_CURRENT')
    }
    const selected = await tx.evaluations.getCurrentDecisionRecord(scope, document.caseId)
    if (selected && !same(selected.id, document.decisionRecordId))
      restrictions.push('SELECTION_SUPERSEDED')
    if (document.selection.applicationCoverageRevisionId) {
      const coverage = present(
        await this.deps.coverages.getById(scope, document.selection.applicationCoverageRevisionId),
      )
      const lineage = await tx.facts?.readLineage(scope, coverage.sourceId, coverage)
      if (
        !lineage ||
        lineage.state !== 'current' ||
        lineage.current?.payloadHash !== coverage.sourceFactPayloadHash
      )
        restrictions.push('EXECUTION_SOURCE_NOT_CURRENT')
    }
    if (['rolled_back', 'failed', 'cancelled'].includes(current.fields.state))
      restrictions.push(`CURRENT_EXECUTION_${current.fields.state.toUpperCase()}`)
    for (const id of current.fields.observationRevisionIds) {
      const observation = present(
        await tx.observations.getRevision(scope, 'execution_observation', id),
      )
      if (
        observation.recordKind === 'execution_observation' &&
        same(
          observation.correctsObservationRevisionId ?? '',
          document.selection.executionObservationRevisionId,
        )
      )
        restrictions.push('EXECUTION_OBSERVATION_CORRECTED')
    }
    return [...new Set(restrictions)]
  }
}
