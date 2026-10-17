import type { DecisionAnalysisRolePhaseBinding } from './decision-labor-phase'
import { calculateDecisionRoleLabor } from './decision-role-labor'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  assertSameEnterpriseScope,
  assertEnterpriseQuantity,
  parseEnterpriseDecimal,
  type EnterpriseScope,
} from './context'
import { sameEnterprisePeriod } from './alternative'
import {
  evaluateOperatingSensitivity,
  type OperatingSensitivityAlternative,
  type OperatingSensitivityScenario,
} from './sensitivity'
import { evaluateInvestmentCashFlow, type InvestmentCashFlowInput } from './investment-cash-flow'
import {
  summarizeResourceUsage,
  assertResourcePoolRevision,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from './resource-pool'
import { assertEnterpriseText } from './business-service'
import type { DecisionAnalysisLaborBasis } from './decision-analysis-labor'
import { decisionAnalysisLaborCost } from './decision-analysis-labor-cost'

export const DECISION_SENSITIVITY_LIMITS = {
  maxAlternatives: 16,
  maxSegments: 32,
  maxEvaluations: 1024,
  maxSearchIterations: 96,
  maxCashEventsPerAlternative: 128,
} as const
export const DECISION_DEMAND_ENGINE_VERSION = 'decision-demand-sensitivity/1'
export interface DecisionDemandAlternative {
  readonly id: string
  readonly operating: OperatingSensitivityAlternative | null
  readonly fixedCash: InvestmentCashFlowInput | null
  readonly laborBasis?: DecisionAnalysisLaborBasis
  readonly roleLaborBases?: readonly DecisionAnalysisLaborBasis[]
  readonly rolePhaseBinding?: DecisionAnalysisRolePhaseBinding
  readonly capacity:
    | 'not_applicable'
    | 'unknown'
    | {
        readonly pool: ResourcePoolRevision
        readonly usage: Omit<ResourceUsageRevision, 'quantity'>
      }
}
export interface DecisionDemandSegment {
  readonly id: string
  readonly min: string
  readonly max: string
  readonly includeMin: boolean
  readonly includeMax: boolean
  readonly alternatives: readonly DecisionDemandAlternative[]
}
export interface DecisionDemandModel extends EnterpriseScope {
  readonly syntheticDependency: boolean
  readonly axisUnit: string
  /** 월 100건×36개월을 같은 비교 기간의 3600건으로 환산합니다. */
  readonly demandMultiplier: string
  readonly template: Omit<OperatingSensitivityScenario, 'id'>
  readonly segments: readonly DecisionDemandSegment[]
}
const invalid = (field: string): never => {
  throw new InvalidInputError(field, '고정 수요 구간·공통 비용 범위·계산 상한을 확인해야 합니다.')
}
export function assertDecisionDemandModel(model: DecisionDemandModel): void {
  assertSameEnterpriseScope(model, model)
  assertEnterpriseText(model.axisUnit, 'axisUnit', 100)
  assertEnterpriseQuantity(model.template.demand)
  Money.zero(model.template.sourceCurrency)
  Money.zero(model.template.reportCurrency)
  const fx = parseEnterpriseDecimal(model.template.exchangeRate)
  if (
    !fx.isPositive() ||
    (model.template.sourceCurrency === model.template.reportCurrency && !fx.equals(Decimal.ONE))
  )
    invalid('exchangeRate')
  const multiplier = parseEnterpriseDecimal(model.demandMultiplier)
  if (
    !multiplier.isPositive() ||
    typeof model.syntheticDependency !== 'boolean' ||
    model.segments.length < 1 ||
    model.segments.length > DECISION_SENSITIVITY_LIMITS.maxSegments
  )
    invalid('segments')
  const ids = new Set<string>(),
    expected = model.segments[0]!.alternatives.map((a) => a.id)
  if (
    expected.length < 2 ||
    expected.length > DECISION_SENSITIVITY_LIMITS.maxAlternatives ||
    new Set(expected).size !== expected.length
  )
    invalid('alternatives')
  model.segments.forEach((segment, index) => {
    assertEnterpriseText(segment.id, 'segmentId', 200)
    const min = parseEnterpriseDecimal(segment.min),
      max = parseEnterpriseDecimal(segment.max),
      previous = model.segments[index - 1]
    if (
      ids.has(segment.id) ||
      min.isNegative() ||
      min.compare(max) >= 0 ||
      typeof segment.includeMin !== 'boolean' ||
      typeof segment.includeMax !== 'boolean' ||
      (!index && !segment.includeMin) ||
      (index === model.segments.length - 1 && !segment.includeMax) ||
      (previous &&
        (!min.equals(Decimal.parse(previous.max)) || previous.includeMax === segment.includeMin)) ||
      segment.alternatives.length !== expected.length ||
      segment.alternatives.some((a, i) => a.id !== expected[i])
    )
      invalid('segmentBoundary')
    ids.add(segment.id)
    for (const alternative of segment.alternatives) {
      assertEnterpriseText(alternative.id, 'alternativeId', 200)
      if (alternative.laborBasis && alternative.roleLaborBases) invalid('roleLaborBases')
      if (alternative.roleLaborBases) {
        if (!alternative.operating || !alternative.rolePhaseBinding) invalid('rolePhaseBinding')
        for (const basis of alternative.roleLaborBases)
          if (
            basis.selection.alternativeRevisionId !== alternative.id ||
            basis.reference.currency !== model.template.sourceCurrency ||
            !basis.selection.phases?.length
          )
            invalid('roleLaborBases')
        for (const basis of alternative.roleLaborBases) {
          const expected = alternative
            .rolePhaseBinding!.phases.filter((item) => item.roleId === basis.selection.roleId)
            .map((item) => item.phase)
          if (
            expected.length !== basis.selection.phases!.length ||
            expected.some((phase) => !basis.selection.phases!.includes(phase))
          )
            invalid('rolePhaseMapping')
        }
        calculateDecisionRoleLabor({
          period: model.template.demand.period,
          assisted: alternative.operating!.assumptions,
          declaredRoles: alternative.rolePhaseBinding!.phases.map((p) => p.roleId),
          roles: alternative.roleLaborBases.map((basis) => ({
            basis,
            phases: basis.selection.phases!,
          })),
          syntheticDependency: model.syntheticDependency,
        })
      }
      if (alternative.laborBasis) {
        const basis = alternative.laborBasis
        if (
          !alternative.operating ||
          basis.selection.alternativeRevisionId !== alternative.id ||
          basis.reference.currency !== model.template.sourceCurrency ||
          basis.reference.employerBurden !== 'excluded' ||
          model.template.sourceCurrency !== model.template.reportCurrency
        )
          invalid('laborBasis')
        decisionAnalysisLaborCost(
          basis,
          model.template.demand.period,
          '0',
          model.syntheticDependency,
        )
      }
      if (alternative.operating) {
        assertSameEnterpriseScope(model, alternative.operating.assumptions.scope)
        if (
          alternative.operating.id !== alternative.id ||
          !sameEnterprisePeriod(
            model.template.demand.period,
            alternative.operating.assumptions.demand.period,
          ) ||
          !alternative.operating.additionalCost.isZero()
        )
          invalid('operatingScope')
      }
      if (alternative.fixedCash) {
        if (
          alternative.fixedCash.flows.length >
          DECISION_SENSITIVITY_LIMITS.maxCashEventsPerAlternative
        )
          invalid('cashSupportLimit')
        assertSameEnterpriseScope(model, alternative.fixedCash)
        if (
          !sameEnterprisePeriod(model.template.demand.period, alternative.fixedCash.reviewPeriod) ||
          alternative.fixedCash.currency !== model.template.sourceCurrency ||
          alternative.fixedCash.cashBasis !== 'nominal'
        )
          invalid('cashScope')
        evaluateInvestmentCashFlow(alternative.fixedCash)
      }
      if (typeof alternative.capacity === 'object') {
        assertSameEnterpriseScope(model, alternative.capacity.pool)
        assertSameEnterpriseScope(model, alternative.capacity.usage)
        assertResourcePoolRevision(alternative.capacity.pool)
        if (
          !sameEnterprisePeriod(model.template.demand.period, alternative.capacity.pool.period) ||
          alternative.capacity.usage.kind !== 'demand'
        )
          invalid('capacityScope')
      } else if (!['unknown', 'not_applicable'].includes(alternative.capacity)) invalid('capacity')
    }
  })
}
export function decisionDemandSegment(model: DecisionDemandModel, value: string) {
  const q = parseEnterpriseDecimal(value)
  return model.segments.find(
    (s) =>
      (q.compare(Decimal.parse(s.min)) > 0 || (s.includeMin && q.equals(Decimal.parse(s.min)))) &&
      (q.compare(Decimal.parse(s.max)) < 0 || (s.includeMax && q.equals(Decimal.parse(s.max)))),
  )
}
/** 그래프와 추정 포트는 같은 운영·현금·자원 계산을 사용하며 용량 밖 비용을 외삽하지 않습니다. */
export function evaluateDecisionDemandPoint(
  model: DecisionDemandModel,
  segment: DecisionDemandSegment | undefined,
  value: string,
  exchangeRate: string,
  baselineId: string,
) {
  const demand = {
    ...model.template.demand,
    value: parseEnterpriseDecimal(value).times(Decimal.parse(model.demandMultiplier)).toString(),
  }
  return (segment?.alternatives ?? model.segments[0]!.alternatives).map((alternative) => {
    const capacity =
      typeof alternative.capacity === 'object'
        ? summarizeResourceUsage(alternative.capacity.pool, [
            { ...alternative.capacity.usage, quantity: demand },
          ]).capacityStatus
        : alternative.capacity
    let reason: string | null = !segment
      ? 'SENSITIVITY_OUTSIDE_DOMAIN'
      : capacity === 'violated'
        ? 'CAPACITY_EXCEEDED'
        : capacity === 'unknown'
          ? 'CAPACITY_UNCONFIRMED'
          : !alternative.operating || !alternative.fixedCash
            ? 'SENSITIVITY_INPUT_UNCONFIRMED'
            : null
    const fixedExpense = alternative.fixedCash
      ? evaluateInvestmentCashFlow(alternative.fixedCash).cashTotal.times(Decimal.fromInteger(-1))
      : null
    // shortcut: 운영 계산은 음수 고정비를 지원하지 않습니다. 순환급 대안을 연결할 때 확장합니다.
    if (fixedExpense?.isNegative()) reason ??= 'SIGNED_FIXED_COST_UNSUPPORTED'
    let cost: CostValue =
      reason !== null
        ? unknownCost(reason, [
            reason === 'CAPACITY_EXCEEDED' || reason === 'CAPACITY_UNCONFIRMED'
              ? 'capacity'
              : 'sensitivityInput',
          ])
        : calculatedCost(
            evaluateOperatingSensitivity(
              model,
              [{ ...alternative.operating!, additionalCost: fixedExpense! }],
              [{ ...model.template, id: 'point', demand, exchangeRate }],
              alternative.id,
            ).scenarios[0]!.alternatives[0]!.cost,
          )
    if (reason === null && (alternative.laborBasis || alternative.roleLaborBases)) {
      const evaluated = evaluateOperatingSensitivity(
        model,
        [
          {
            ...alternative.operating!,
            humanPricePerMinute: Money.zero(model.template.sourceCurrency),
            additionalCost: fixedExpense!,
          },
        ],
        [{ ...model.template, id: 'labor-point', demand, exchangeRate }],
        alternative.id,
      ).scenarios[0]!.alternatives[0]!
      const labor = alternative.roleLaborBases
        ? calculateDecisionRoleLabor({
            period: demand.period,
            assisted: { ...alternative.operating!.assumptions, demand },
            declaredRoles: alternative.rolePhaseBinding!.phases.map((p) => p.roleId),
            roles: alternative.roleLaborBases.map((basis) => ({
              basis,
              phases: basis.selection.phases!,
            })),
            syntheticDependency: model.syntheticDependency,
          }).total
        : decisionAnalysisLaborCost(
            alternative.laborBasis!,
            demand.period,
            evaluated.operating.alternativeMinutes.toString(),
            model.syntheticDependency,
          )
      cost = sumCosts([calculatedCost(evaluated.cost), labor])
      if (cost.status !== 'calculated')
        reason = cost.status === 'unknown' ? cost.reasonCode : 'LABOR_ROLE_PHASE_UNCONFIRMED'
    }
    return {
      id: alternative.id,
      cost,
      costScope: 'direct_only' as const,
      costComparison: reason === null ? ('comparable' as const) : ('unknown' as const),
      capacity,
      baseline: alternative.id === baselineId,
    }
  })
}
