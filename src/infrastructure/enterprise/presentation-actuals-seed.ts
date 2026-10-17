import 'server-only'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCandidateInputDto } from '@/application/enterprise/dtos/decisions'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createEnterpriseDecisionRoutes,
  type EnterpriseDecisionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createDecisionFollowupRoutes } from '@/infrastructure/http/routes/enterprise-decision-followup-api'
import { parseDecisionFollowupComparison } from '@/infrastructure/persistence/decision-followup-schema'
import { decisionRecordSchema } from '@/infrastructure/persistence/decision-case-schema'
import type { createPresentationFollowupDependencies } from '@/infrastructure/db/presentation-followup-dependencies'
import { createPresentationMonthlyInputs } from './presentation-monthly-inputs'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationDecision } from './presentation-decision-seed'
import { seedPresentationExecutionCoverage } from './presentation-execution-coverage-seed'
import type { createPresentationCoverageFeed } from './presentation-coverage-feed'
import type { seedPresentationMonthlyObservations } from './presentation-monthly-seed'

/** 월별 원문·적용 범위·비교를 기존 명령으로 고정합니다. */
export async function seedPresentationMonthlyComparisons(
  deps: EnterpriseDecisionApiDependencies,
  followupDeps: ReturnType<typeof createPresentationFollowupDependencies>,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  feed: ReturnType<typeof createPresentationCoverageFeed>,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly monthly: Awaited<ReturnType<typeof seedPresentationMonthlyObservations>>
  },
) {
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const routes = createEnterpriseDecisionRoutes(deps)
  const followup = createDecisionFollowupRoutes(followupDeps)
  const choose = (serviceKey: string, month: string) => {
    const row = input.monthly.find((item) => item.serviceKey === serviceKey && item.month === month)
    const definition = dataset.services.find((item) => item.key === serviceKey)
    const service = input.services.find((item) => item.key === serviceKey)
    if (!row || !definition || !service) throw new PlatformError('NOT_FOUND')
    if (
      row.outcome.service.entityId !== service.entityId ||
      row.outcome.service.revisionId !== service.revisionId ||
      canonicalJson(row.inputs) !==
        canonicalJson(createPresentationMonthlyInputs(definition, month))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return row
  }
  const choices = [
    ['CS-G01', 'U01', '2026-09'],
    ['CS-G02', 'U02', '2026-09'],
    ['CS-G03', 'U05', '2026-09'],
    ['CS-G04', 'U06', '2026-08'],
    ['CS-G05', 'U07', '2026-08'],
  ] as const
  const result = []
  for (const [key, serviceKey, month] of choices) {
    const row = dataset.cases.find((item) => item.key === key)!
    const planned = choose(serviceKey, month)
    const actual = key === 'CS-G05' ? choose(serviceKey, '2026-09') : planned
    const { service, period, definition, requirement } = planned.outcome
    const target = {
      type: 'service' as const,
      serviceId: service.entityId,
      serviceRevisionId: service.revisionId,
    }
    const candidate = (candidateKey: string, name: string): DecisionCandidateInputDto => ({
      key: candidateKey,
      name,
      changeType: candidateKey === 'baseline' ? 'defer' : 'api',
      period,
      costCoverage: 'direct_only',
      missingCostFields: [],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_MEASURED_SEPARATELY' },
      components: [
        {
          target,
          execution: null,
          period,
          humanMinutes: null,
          costLines: [
            {
              economicEventKey: `${key}:monthly-plan`,
              sourceLineKey: `${key}:monthly-plan`,
              recognitionBasis: 'period_cost',
              period,
              inclusion: 'included',
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost: {
                status: 'calculated',
                value: { amount: planned.inputs.planned.reportedPeriodCost, currency: 'KRW' },
              },
            },
          ],
        },
      ],
      assumptions: [
        {
          field: 'comparisonScope',
          statement: '같은 월의 공급 비용 계획이며 전체 TCA·인과 효과·실현 절감과 구분합니다.',
        },
      ],
      evidence: [planned.source.ref],
    })
    const decision = await seedPresentationDecision(deps, {
      ...input,
      key,
      fields: {
        name: row.title,
        purpose: row.conditionSummary,
        decisionType: 'operating_model',
        ownerRole: '업무 운영 담당',
        targets: [target],
        period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        costBoundaryRevisionId: planned.costs.planned.ledger.boundary.id,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: [
          candidate('baseline', '월간 유지 계획'),
          candidate('selected', '월간 검토 계획'),
        ],
      },
    })
    const params = { organizationId: scope.organizationId, caseId: decision.decisionCase.id }
    const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${params.caseId}`
    const selected = decisionRecordSchema.parse(
      await commands.send(
        routes.decisionRecord,
        `${base}/decisions`,
        params,
        {
          dataMode: 'demo',
          expectedCaseRevisionId: decision.revision.id,
          evaluationRunId: decision.evaluation.id,
          expectedCurrentDecisionRecordId: null,
          selectionType: 'select',
          selectedAlternativeRevisionId: decision.alternatives.find(
            (item) => item.name === '월간 검토 계획',
          )!.id,
          reason: '월간 공급 비용 계획을 후속 관측과 비교할 기준으로 선택합니다.',
          conditions: [
            '기준 계획은 자체 기록 가정이며 원문 기준일과 현재 시스템 등록 시각을 구분합니다.',
            '전체 비용·인과 효과·실현 절감은 별도로 확인합니다.',
          ],
        },
        'monthly-decision-select',
        key,
      ),
    )
    const prepared = await seedPresentationExecutionCoverage(
      deps,
      followupDeps,
      evidenceDeps,
      feed,
      {
        ...input,
        key,
        serviceKey,
        serviceId: service.entityId,
        serviceRevisionId: service.revisionId,
        populationId: planned.outcome.populationId,
        cohortId: planned.plannedQuality.revision.cohort.cohortId,
        period,
        decision,
        decisionRecordId: selected.id,
      },
    )
    const comparisons: DecisionFollowupComparisonDocument[] = []
    for (const phase of key === 'CS-G03'
      ? (['original', 'corrected'] as const)
      : (['original'] as const)) {
      const cost = phase === 'corrected' ? actual.costs.corrected : actual.costs.actual
      if (phase === 'corrected' && !cost) throw new PlatformError('NOT_FOUND')
      const measures = key !== 'CS-G05'
      const comparison = parseDecisionFollowupComparison(
        await commands.send(
          followup.createComparison,
          `${base}/followup-comparisons`,
          params,
          {
            dataMode: 'demo',
            decisionRecordId: selected.id,
            evaluationRunId: decision.evaluation.id,
            evaluationFingerprint: decision.evaluation.document.fingerprint,
            executionPlanRevisionId: prepared.execution.revisionId,
            executionObservationRevisionId: prepared.coverage.executionObservationRevisionId,
            applicationCoverageRevisionId: prepared.coverage.id,
            adjustedPlanLedgerRevisionId: planned.costs.planned.ledger.revision.id,
            actualCostLedgerRevisionId: cost?.ledger.revision.id ?? null,
            adjustedOutcomeDatasetRevisionId: measures ? planned.plannedQuality.revision.id : null,
            actualOutcomeDatasetRevisionId: measures
              ? (actual.actualQuality?.revision.id ?? null)
              : null,
            adjustedLaborDatasetRevisionId: measures ? planned.baselineLabor.revision.id : null,
            actualLaborDatasetRevisionId: measures
              ? (actual.actualLabor?.revision.id ?? null)
              : null,
            parentComparisonId: comparisons[0]?.id ?? null,
            producerEventKey: `presentation:${input.sessionId}:${key}:${phase}`,
          },
          'monthly-comparison',
          `${key}:${phase}`,
        ),
      )
      comparisons.push(comparison)
    }
    result.push({
      catalogKey: key,
      caseId: params.caseId,
      revisionId: decision.revision.id,
      evaluationRunId: decision.evaluation.id,
      selected,
      ...prepared,
      comparisons,
    })
  }
  return result
}
