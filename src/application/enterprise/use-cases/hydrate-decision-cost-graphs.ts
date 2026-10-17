import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { evaluateDecisionFeedMapping } from '@/domain/enterprise/decision-feed-mapping'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import type { DecisionFeedMappingRevision } from '@/domain/enterprise/decision-feed-mapping'
import type { ActualCostBasis } from '@/domain/enterprise/actuals-comparison'
import type {
  DecisionCostGraphPin,
  DecisionCostTrendPoint,
} from '@/domain/enterprise/decision-cost-drivers'
import { DECISION_COST_RECONCILIATION_POLICY } from '@/domain/enterprise/decision-cost-reconciliation'
import { createDecisionCostGraphs, type DecisionCostGraphInput } from '../decision-cost-graphs'
import { reconcileDecisionServiceInputs } from '../decision-reconciled-inputs'
import type { EnterpriseDecisions } from './decisions'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionServiceInputEntry } from '../dtos/decision-service-inputs'
import { decisionFactDataReferences } from '../decision-fact-access'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { DecisionAnalysisPublicInputs } from '../ports/decision-analysis-public-inputs'
import { readDecisionModelApiDriverBasis } from '../read-decision-model-api-drivers'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import { pairDecisionModelApiDrivers } from '../decision-model-api-drivers'

export const DECISION_COST_GRAPH_HYDRATION_POLICY = 'decision-cost-graph-hydration/1' as const
export interface DecisionCostGraphSelection {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly comparisonEvaluationRunId?: string
}
interface Dependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly workflowReader: Pick<EnterpriseDecisions, 'readWorkflowEvaluation'>
  readonly modelReferences?: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
  readonly publicReferences?: DecisionAnalysisPublicInputs
  readonly requestNow?: () => Date
}
const factKey = (ref: { sourceId: string; sourceRecordKey: string; sourceRevision: string }) =>
  canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision])
const integrity = (): never => {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
export function decisionCostTrendOrigin(
  lines: readonly Pick<CostLineRevision, 'origin' | 'sourceDecisionFact'>[],
  billingIds: ReadonlySet<string>,
): 'observed' | 'forecast' | 'unavailable' {
  if (!lines.length) return 'unavailable'
  if (
    lines.every(
      (line) =>
        line.origin === 'organization_record' &&
        line.sourceDecisionFact !== undefined &&
        billingIds.has(line.sourceDecisionFact.fact.recordId) &&
        (line.sourceDecisionFact.reconciliation?.inputs.every((input) =>
          billingIds.has(input.fact.recordId),
        ) ??
          true),
    )
  )
    return 'observed'
  if (
    lines.every((line) =>
      ['engine_projection', 'public_rate_estimate', 'manual_assumption'].includes(line.origin),
    )
  )
    return 'forecast'
  return 'unavailable'
}
/** 서버의 고정 평가 ID에서만 입력을 조립합니다. 원금액이나 요인 금액을 명령으로 받지 않습니다. */
export class HydrateDecisionCostGraphs {
  constructor(private readonly deps: Dependencies) {}
  private async source(
    context: RequestContext,
    selection: DecisionCostGraphSelection,
    evaluationRunId: string,
  ) {
    const workflow = await this.deps.workflowReader.readWorkflowEvaluation(
      context,
      { ...selection, evaluationRunId },
      { now: () => context.now.toISOString() },
    )
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      const access = {
        actor: context.actor,
        organizationId: selection.scope.organizationId,
        action: 'enterprise.read' as const,
      }
      await tx.currentAccess.requireReadAccess(access)
      assertSameEnterpriseScope(selection.scope, workflow)
      if (workflow.id !== evaluationRunId) integrity()
      const manifest = workflow.document.result.inputManifest
      const revision = await tx.cases.getRevision(selection.scope, workflow.caseRevisionId)
      if (
        !revision ||
        revision.entityId !== selection.caseId ||
        revision.id !== manifest.caseInput.caseRevisionId ||
        revision.payloadHash !== manifest.caseInput.casePayloadHash
      )
        throw new PlatformError('NOT_FOUND')
      const candidates = []
      for (const ref of manifest.tcaInputs.filter(
        (v) => v.alternativeRevisionId === manifest.caseInput.baselineAlternativeRevisionId,
      )) {
        const tca = await tx.tcaEvaluations.getById(selection.scope, ref.runId)
        if (
          !tca ||
          tca.document.fingerprint !== ref.fingerprint ||
          tca.document.inputHash !== ref.inputHash ||
          tca.document.resultHash !== ref.resultHash
        )
          integrity()
        const boundary = await tx.costLedgers.getBoundaryRevision(
          selection.scope,
          tca!.document.inputManifest.boundaryRevisionId,
        )
        if (
          !boundary ||
          boundary.id !== ref.boundaryRevisionId ||
          boundary.payloadHash !== ref.boundaryHash ||
          boundary.payloadHash !== tca!.document.inputManifest.boundaryHash
        )
          integrity()
        if (
          (boundary!.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost') ===
          revision.costBasis
        )
          candidates.push({ tca: tca!, boundary: boundary! })
      }
      if (candidates.length !== 1)
        throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_TCA_UNAVAILABLE')
      const { tca, boundary } = candidates[0]!
      assertSameEnterpriseScope(selection.scope, tca)
      assertSameEnterpriseScope(selection.scope, boundary)
      if (
        boundary.target.type !== 'service' ||
        !sameEnterprisePeriod(boundary.period, revision.period) ||
        boundary.reportingCurrency !== revision.currency ||
        !revision.targets.some(
          (v) =>
            v.type === 'service' &&
            boundary.target.type === 'service' &&
            v.serviceId === boundary.target.serviceId,
        )
      )
        integrity()
      const ledger = await tx.costLedgers.getLedgerRevision(
        selection.scope,
        tca.document.inputManifest.ledgerRevisionId,
      )
      if (
        !ledger ||
        ledger.payloadHash !== tca.document.inputManifest.ledgerHash ||
        ledger.boundaryRevisionId !== boundary.id
      )
        integrity()
      await requireTcaLedgerReadAccess(tx, context, boundary, ledger!, this.deps.hasher)
      const snapshot = tx.inputSnapshots
        ? await tx.inputSnapshots.getByLedger(selection.scope, ledger!.id)
        : null
      if (snapshot)
        await tx.currentAccess.requireReadAccess({
          ...access,
          references: await tx.inputSnapshots!.requiredReferences(snapshot),
        })
      const facts = new Map<string, { id: string; fact: DecisionFact }>(),
        mappings = new Map<string, DecisionFeedMappingRevision>()
      if (snapshot) {
        if (!tx.facts || !tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        for (const ref of [
          ...snapshot.inputManifest.dependencies,
          ...snapshot.inputManifest.lineages.flatMap((v) => v.revisions),
        ]) {
          const row = await tx.facts.getFact(selection.scope, ref.sourceId, ref)
          if (
            !row ||
            row.fact.payloadHash !== ref.payloadHash ||
            ('id' in ref && row.id !== ref.id)
          )
            integrity()
          facts.set(factKey(ref), { id: row!.id, fact: row!.fact })
        }
        for (const ref of snapshot.inputManifest.mappings) {
          const mapping = await tx.feedMappings.getRevision(selection.scope, ref.id)
          if (!mapping || mapping.payloadHash !== ref.payloadHash) integrity()
          mappings.set(ref.id, mapping!)
        }
        await tx.currentAccess.requireReadAccess({
          ...access,
          references: decisionFactDataReferences(
            selection.scope,
            [...facts.values()].map((v) => v.fact.kind),
          ),
        })
      }
      const entries: DecisionServiceInputEntry[] = snapshot
        ? snapshot.inputManifest.lineages.map((lineage) => {
            const row = [...facts.values()].find((v) => v.id === lineage.capturedId) ?? null
            const mapping = lineage.mapping ? mappings.get(lineage.mapping.id) : null
            return {
              ...lineage,
              sourceId: lineage.revisions[0]!.sourceId,
              lineage: {
                revisions: lineage.revisions,
                missingParents: lineage.missingParents,
                issues: snapshot.lineageIssues[snapshot.inputManifest.lineages.indexOf(lineage)]!,
              },
              fact: row?.fact ?? null,
              allocation: row && mapping ? evaluateDecisionFeedMapping(row.fact, mapping) : null,
            }
          })
        : []
      const dependencies = snapshot
        ? snapshot.inputManifest.dependencies.map((ref) => facts.get(factKey(ref))!)
        : []
      const usedIds = new Set(
        ledger!.lines.flatMap(
          (line) =>
            line.sourceDecisionFact?.reconciliation?.inputs.map((v) => v.fact.recordId) ??
            (line.sourceDecisionFact ? [line.sourceDecisionFact.fact.recordId] : []),
        ),
      )
      const reconciliation =
        snapshot?.version === 2
          ? reconcileDecisionServiceInputs(
              {
                entries: entries.filter(
                  (entry) => entry.capturedId !== null && usedIds.has(entry.capturedId),
                ),
                dependencies,
                service: snapshot.inputManifest.service,
              },
              true,
            ).result
          : null
      const pins: DecisionCostGraphPin[] = [
        {
          kind: 'tca_evaluation',
          id: tca.id,
          payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(tca.document)),
        },
      ]
      if (snapshot)
        pins.push({
          kind: 'input_snapshot',
          id: snapshot.ledgerRevisionId,
          payloadHash: snapshot.payloadHash,
        })
      for (const row of facts.values())
        pins.push({ kind: 'decision_fact', id: row.id, payloadHash: row.fact.payloadHash })
      const serviceTarget = boundary.target
      if (serviceTarget.type !== 'service') throw new PlatformError('INTEGRITY_VIOLATION')
      const basis: ActualCostBasis = {
        ...selection.scope,
        serviceId: serviceTarget.serviceId,
        period: boundary.period,
        currency: boundary.reportingCurrency,
        recognitionBasis: revision.costBasis,
        scopeKey: canonicalJson({
          taxonomy: boundary.taxonomyVersion,
          tax: boundary.taxPolicy,
          fx: boundary.fxPolicyRevisionId,
          allocation: boundary.allocationPolicyRevisionId,
          categories: boundary.categoryScope
            .map((v) => [v.categoryId, v.status])
            .sort((a, b) => compareText(a[0]!, b[0]!)),
        }),
      }
      const total = tca.document.result.total
      const money =
        total.status === 'calculated'
          ? total.value
          : total.status === 'unknown'
            ? total.knownPartial
            : undefined
      if (money && money.currency !== basis.currency) integrity()
      const amount = { amount: money?.amount ?? null, complete: total.status === 'calculated' }
      const billing = [...facts.values()]
        .filter((v) => usedIds.has(v.id))
        .map((v) => v.fact)
        .filter((v): v is Extract<DecisionFact, { kind: 'billing' }> => v.kind === 'billing')
      const reasons: string[] = [
        'API_DRIVER_STRUCTURE_UNAVAILABLE',
        ...(!snapshot && usedIds.size ? ['LEGACY_FULL_INPUT_SNAPSHOT_UNAVAILABLE'] : []),
      ]
      let trend: DecisionCostTrendPoint | null = null
      const temporalOrigin = decisionCostTrendOrigin(
        ledger!.lines,
        new Set(
          [...facts.values()].filter((row) => row.fact.kind === 'billing').map((row) => row.id),
        ),
      )
      if (billing.length && temporalOrigin === 'observed') {
        const periods = billing.map((v) => v.effectivePeriod)
        const coveredPeriod = {
          ...basis.period,
          start: [basis.period.start, ...periods.map((v) => v.start)].sort(
            (a, b) => Date.parse(b) - Date.parse(a),
          )[0]!,
          end: [basis.period.end, ...periods.map((v) => v.end)].sort(
            (a, b) => Date.parse(a) - Date.parse(b),
          )[0]!,
        }
        const aligned = periods.every((period) => sameEnterprisePeriod(period, periods[0]!))
        const estimated = reconciliation
          ? reconciliation.groups.some((group) =>
              group.ranges.some(
                (range) => range.status === 'uncovered' && range.estimated.length > 0,
              ),
            )
          : billing.some((v) => v.data.estimated)
        reasons.push('DATA_THROUGH_NOT_FIXED')
        if (!aligned || Date.parse(coveredPeriod.start) >= Date.parse(coveredPeriod.end))
          reasons.push('TEMPORAL_SCOPE_NOT_ALIGNED')
        else
          trend = {
            ...basis,
            key: `evaluation:${evaluationRunId}`,
            kind: 'observed',
            representation: estimated ? 'usage_estimate' : 'invoiced_cost',
            coveredPeriod,
            dataThrough: null,
            ...amount,
            pins,
          }
      } else if (temporalOrigin === 'forecast') {
        trend = {
          ...basis,
          key: `evaluation:${evaluationRunId}`,
          kind: 'forecast',
          representation: 'forecast',
          coveredPeriod: basis.period,
          dataThrough: null,
          ...amount,
          pins,
        }
      } else reasons.push('TEMPORAL_REPRESENTATION_UNAVAILABLE')
      const fixed = {
        workflow: {
          id: workflow.id,
          caseRevisionId: workflow.caseRevisionId,
          inputManifestHash: workflow.document.inputManifestHash,
          resultHash: workflow.document.resultHash,
          fingerprint: workflow.document.fingerprint,
        },
        tca,
        boundary,
        ledger: {
          id: ledger!.id,
          payloadHash: ledger!.payloadHash,
          costLines: ledger!.lines.map((line) => ({
            id: line.id,
            payloadHash: line.payloadHash,
            sourceDecisionFact: line.sourceDecisionFact ?? null,
            evidence: line.evidence,
            rate: line.rate
              ? { amount: line.rate.amount.toString(), currency: line.rate.currency }
              : null,
            unitCharge: line.unitCharge
              ? {
                  ...line.unitCharge,
                  input: {
                    ...line.unitCharge.input,
                    rate: line.unitCharge.input.rate
                      ? {
                          ...line.unitCharge.input.rate,
                          price: line.unitCharge.input.rate.price
                            ? {
                                amount: line.unitCharge.input.rate.price.amount.toString(),
                                currency: line.unitCharge.input.rate.price.currency,
                              }
                            : null,
                        }
                      : null,
                  },
                  calculation: {
                    ...line.unitCharge.calculation,
                    cost: tcaCostDto(line.unitCharge.calculation.cost),
                  },
                }
              : null,
          })),
        },
        snapshot,
        facts: [...facts.values()].sort((a, b) => compareText(a.id, b.id)),
        mappings: [...mappings.values()].sort((a, b) => compareText(a.id, b.id)),
        reconciliation,
      }
      const apiDriverBasis = await readDecisionModelApiDriverBasis({
        context,
        boundary,
        ledger: ledger!,
        tx,
        hasher: this.deps.hasher,
        reference: {
          evaluationRunId: workflow.id,
          evaluationFingerprint: workflow.document.fingerprint,
          caseRevision: revision!,
        },
        ...(this.deps.modelReferences ? { modelReferences: this.deps.modelReferences } : {}),
        ...(this.deps.publicReferences ? { publicReferences: this.deps.publicReferences } : {}),
      })
      return {
        basis,
        amount,
        pins,
        trend,
        reasons,
        fixed,
        apiDriverBasis,
        syntheticDependency:
          tca.document.result.syntheticDependency || (snapshot?.syntheticDependency ?? false),
      }
    })
  }
  private async hydrate(context: RequestContext, selection: DecisionCostGraphSelection) {
    const after = await this.source(context, selection, selection.evaluationRunId)
    const before = selection.comparisonEvaluationRunId
      ? await this.source(context, selection, selection.comparisonEvaluationRunId)
      : null
    const driverGroups = pairDecisionModelApiDrivers(
      before?.apiDriverBasis ?? null,
      after.apiDriverBasis,
    )
    const reasons = [
      ...after.reasons,
      ...(before?.reasons ?? []),
      ...(!before ? ['COMPARISON_EVALUATION_REQUIRED'] : []),
    ]
    if (driverGroups.length) {
      for (let index = reasons.length - 1; index >= 0; index--)
        if (reasons[index] === 'API_DRIVER_STRUCTURE_UNAVAILABLE') reasons.splice(index, 1)
      reasons.push('CACHE_NOT_IN_FIXED_MODEL', 'FIXED_MODEL_API_CONDITIONAL_COUNTERFACTUAL')
    }
    const samePeriod = !before || sameEnterprisePeriod(before.basis.period, after.basis.period)
    const overlap =
      before && Date.parse(before.basis.period.end) > Date.parse(after.basis.period.start)
    const trend = [
      ...(!samePeriod && !overlap && before?.trend ? [before.trend] : []),
      ...(after.trend ? [after.trend] : []),
    ]
    if (before && samePeriod) reasons.push('SAME_PERIOD_REVISION_NOT_ADDED_TWICE')
    if (before && !samePeriod && overlap) reasons.push('OVERLAPPING_PERIODS_NOT_COMPARABLE')
    const graphInput: DecisionCostGraphInput = {
      before: before?.basis ?? after.basis,
      after: after.basis,
      periodPolicy: samePeriod ? 'same_period' : 'sequential_periods',
      openingPins: before?.pins ?? [],
      closingPins: after.pins,
      reconciliationPolicy:
        after.fixed.reconciliation || before?.fixed.reconciliation
          ? DECISION_COST_RECONCILIATION_POLICY
          : null,
      syntheticDependency: after.syntheticDependency || (before?.syntheticDependency ?? false),
      trend,
      waterfall: {
        currency: after.basis.currency,
        opening: before?.amount ?? { amount: null, complete: false },
        closing: after.amount,
        groups: driverGroups,
      },
    }
    const graphs = await createDecisionCostGraphs(graphInput, this.deps.hasher)
    const fixedSources = [...(before ? [before.fixed] : []), after.fixed]
    const inputManifest = {
      policyVersion: DECISION_COST_GRAPH_HYDRATION_POLICY,
      selection,
      fixedSources,
      graphInput,
      ...(driverGroups.length
        ? { apiDriverSources: [before!.apiDriverBasis, after.apiDriverBasis] }
        : {}),
    }
    const inputManifestHash = await this.deps.hasher.sha256Hex(canonicalJson(inputManifest))
    const result = {
      format: 'ai-cost-dashboard/decision-cost-graph-hydration' as const,
      version: 1 as const,
      policyVersion: DECISION_COST_GRAPH_HYDRATION_POLICY,
      selection,
      fixedSources,
      graphInput,
      ...(driverGroups.length
        ? { apiDriverSources: [before!.apiDriverBasis, after.apiDriverBasis] }
        : {}),
      graphs,
      reasons: [...new Set(reasons)].sort(),
      inputManifestHash,
      fingerprint: await this.deps.hasher.sha256Hex(
        canonicalJson({ inputManifestHash, graphFingerprint: graphs.fingerprint }),
      ),
      accessValidation: 'checked_at_hydration_and_return' as const,
      persisted: false as const,
    }
    return result
  }
  async execute(context: RequestContext, raw: DecisionCostGraphSelection) {
    const selection: DecisionCostGraphSelection = {
      scope: structuredClone(raw.scope),
      caseId: raw.caseId,
      evaluationRunId: raw.evaluationRunId,
      ...(raw.comparisonEvaluationRunId !== undefined
        ? { comparisonEvaluationRunId: raw.comparisonEvaluationRunId }
        : {}),
    }
    assertEnterpriseScope(selection.scope)
    assertEnterpriseUuid(selection.caseId)
    assertEnterpriseUuid(selection.evaluationRunId)
    if (selection.comparisonEvaluationRunId !== undefined)
      assertEnterpriseUuid(selection.comparisonEvaluationRunId)
    const normalized: DecisionCostGraphSelection = {
      scope: { ...selection.scope, organizationId: selection.scope.organizationId.toLowerCase() },
      caseId: selection.caseId.toLowerCase(),
      evaluationRunId: selection.evaluationRunId.toLowerCase(),
      ...(selection.comparisonEvaluationRunId !== undefined
        ? { comparisonEvaluationRunId: selection.comparisonEvaluationRunId.toLowerCase() }
        : {}),
    }
    const request: RequestContext = {
      actor: structuredClone(context.actor),
      requestId: context.requestId,
      now: new Date(context.now),
    }
    const result = await this.hydrate(request, normalized),
      checked = await this.hydrate(
        { ...request, now: this.deps.requestNow?.() ?? new Date() },
        normalized,
      )
    if (result.fingerprint !== checked.fingerprint) integrity()
    return checked
  }
  async replay(
    context: RequestContext,
    stored: DecisionCostGraphHydration,
  ): Promise<DecisionCostGraphHydration> {
    if (stored.policyVersion !== DECISION_COST_GRAPH_HYDRATION_POLICY)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const reproduced = await this.execute(context, stored.selection)
    if (
      stored.format !== reproduced.format ||
      stored.version !== reproduced.version ||
      canonicalJson(stored) !== canonicalJson(reproduced)
    )
      integrity()
    return reproduced
  }
}
export type DecisionCostGraphHydration = Awaited<ReturnType<HydrateDecisionCostGraphs['execute']>>
