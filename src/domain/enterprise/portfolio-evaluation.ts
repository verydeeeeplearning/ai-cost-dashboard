import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import {
  ENTERPRISE_RECOGNITION_BASES,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterpriseRecognitionBasis,
  type EnterprisePeriod,
} from './context'
import {
  assertAlternativeRevision,
  assertEnterpriseCostValue,
  sameEnterprisePeriod,
  type AlternativeRevision,
  type EnterpriseEconomicCostLine,
} from './alternative'
import {
  assertPortfolioRevision,
  type PortfolioRevision,
  type PortfolioChoice,
  type PortfolioConstraint,
} from './portfolio'
import {
  summarizeResourceUsage,
  assertResourcePoolRevision,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from './resource-pool'

export const ENTERPRISE_PORTFOLIO_ENGINE_VERSION = 'enterprise-portfolio-2.0.0'
export interface PortfolioWorkflowCostOverlay extends EnterpriseScope {
  readonly choiceId: string
  readonly alternativeRevisionId: string
  readonly alternativePayloadHash: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly engineArtifactHash: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly costScope: 'full_tca' | 'direct_only' | 'unknown'
  readonly cost: CostValue
  readonly syntheticDependency: boolean
  readonly tcaInputs: readonly {
    readonly alternativeRevisionId: string
    readonly runId: string
    readonly fingerprint: string
    readonly inputHash: string
    readonly resultHash: string
    readonly engineVersion: string
    readonly engineArtifactHash: string | null
    readonly policyVersion: string
    readonly boundaryRevisionId: string
    readonly boundaryHash: string
    readonly ledgerRevisionId: string
    readonly ledgerHash: string
    readonly economicEventIds: readonly string[]
    readonly includedInEconomicEventIds: readonly string[]
  }[]
}
export type PortfolioPinnedCost =
  | {
      readonly status: 'calculated'
      readonly value: { readonly amount: string; readonly currency: string }
    }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      readonly knownPartial?: { readonly amount: string; readonly currency: string }
    }
export type PortfolioWorkflowCostManifest = Omit<PortfolioWorkflowCostOverlay, 'cost'> & {
  readonly cost: PortfolioPinnedCost
}
const pinnedCost = (cost: CostValue): PortfolioPinnedCost =>
  cost.status === 'calculated'
    ? {
        status: 'calculated',
        value: { amount: cost.value.amount.toString(), currency: cost.value.currency },
      }
    : cost.status === 'not_applicable'
      ? cost
      : {
          status: 'unknown',
          reasonCode: cost.reasonCode,
          missingFields: [...cost.missingFields],
          ...(cost.knownPartial === undefined
            ? {}
            : {
                knownPartial: {
                  amount: cost.knownPartial.amount.toString(),
                  currency: cost.knownPartial.currency,
                },
              }),
        }
export type PortfolioConstraintManifest = PortfolioConstraint extends infer Constraint
  ? Constraint extends { readonly limit: Money | null }
    ? Omit<Constraint, 'limit'> & {
        readonly limit: { readonly amount: string; readonly currency: string } | null
      }
    : Constraint
  : never
export interface PortfolioConstraintResult {
  readonly id: string
  readonly status: 'feasible' | 'violated' | 'unknown'
  readonly reasonCode: string | null
}
export interface PortfolioEvaluationResult extends EnterpriseScope {
  readonly inputManifest: {
    readonly engineVersion: typeof ENTERPRISE_PORTFOLIO_ENGINE_VERSION
    readonly portfolioRevisionId: string
    readonly portfolioPayloadHash: string
    readonly baselineRevisionId: string | null
    readonly period: EnterprisePeriod
    readonly currency: string
    readonly constraints: readonly PortfolioConstraintManifest[]
    readonly choices: readonly (PortfolioChoice & { readonly alternativePayloadHash: string })[]
    readonly resourceRevisions: readonly { readonly id: string; readonly payloadHash: string }[]
    readonly usageRevisions: readonly { readonly id: string; readonly payloadHash: string }[]
    readonly workflowCostOverlays: readonly PortfolioWorkflowCostManifest[]
  }
  readonly syntheticDependency: boolean
  readonly costs: Readonly<Record<EnterpriseRecognitionBasis, CostValue>>
  readonly costScope: 'full_tca' | 'direct_only' | 'unknown'
  readonly humanMinutesByRole: Readonly<Record<string, Decimal | null>>
  readonly outcomes: readonly {
    readonly choiceId: string
    readonly outcome: AlternativeRevision['outcome']
  }[]
  readonly sourceEconomicEventIds: readonly string[]
  readonly constraints: readonly PortfolioConstraintResult[]
  readonly status: 'feasible' | 'violated' | 'unknown'
  readonly missingDependencyChoiceIds: readonly string[]
  readonly claimEligibility: {
    readonly optimal: false
    readonly organizationUnitCost: false
    readonly technicalSloValidated: false
    readonly realizedRoi: false
  }
}
export interface EvaluatePortfolioDomainInput {
  readonly portfolio: PortfolioRevision
  readonly alternatives: readonly AlternativeRevision[]
  readonly resources: readonly ResourcePoolRevision[]
  readonly usages: readonly ResourceUsageRevision[]
  readonly workflowCostOverlays?: readonly PortfolioWorkflowCostOverlay[]
}

function scaledCost(cost: CostValue, scale: Decimal): CostValue {
  if (cost.status === 'calculated') return calculatedCost(cost.value.times(scale))
  if (cost.status === 'unknown')
    return unknownCost(cost.reasonCode, cost.missingFields, cost.knownPartial?.times(scale))
  return cost
}
function costSignature(cost: CostValue): string {
  return cost.status === 'calculated'
    ? `${cost.status}:${cost.value.currency}:${cost.value.amount}`
    : cost.status === 'unknown'
      ? `${cost.status}:${cost.reasonCode}:${[...cost.missingFields].sort().join(',')}:${cost.knownPartial?.currency ?? ''}:${cost.knownPartial?.amount ?? ''}`
      : `${cost.status}:${cost.reasonCode}`
}
function periodContained(inside: EnterprisePeriod, outside: EnterprisePeriod): boolean {
  return (
    inside.timeZone === outside.timeZone &&
    Date.parse(inside.start) >= Date.parse(outside.start) &&
    Date.parse(inside.end) <= Date.parse(outside.end)
  )
}
function intersects(a: EnterprisePeriod, b: EnterprisePeriod): boolean {
  return Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end)
}
function addSourceLine(
  lines: Map<string, EnterpriseEconomicCostLine>,
  raw: EnterpriseEconomicCostLine,
  scale: Decimal,
): void {
  const line = { ...raw, cost: scaledCost(raw.cost, scale) }
  if (line.inclusion === 'excluded') return
  const key = `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`,
    previous = lines.get(key)
  if (
    previous &&
    (costSignature(previous.cost) !== costSignature(line.cost) ||
      previous.inclusion !== line.inclusion ||
      !sameEnterprisePeriod(previous.period, line.period) ||
      previous.includedInEconomicEventId !== line.includedInEconomicEventId)
  )
    throw new InvalidInputError('economicEventId', '같은 원천 사건의 금액·기간·포함 관계가 다르다.')
  lines.set(key, line)
}

/** 선택 조합의 고정 원천을 다시 집계합니다. 누락된 공통 기반을 자동 선택하거나 예약하지 않습니다. */
export function evaluatePortfolio(input: EvaluatePortfolioDomainInput): PortfolioEvaluationResult {
  const { portfolio } = input
  assertPortfolioRevision(portfolio)
  const selectedIds = new Set(portfolio.selectedChoiceIds.map((id) => id.toLowerCase()))
  const choices = portfolio.choices
    .filter((choice) => selectedIds.has(choice.id.toLowerCase()))
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
  const alternatives = new Map<string, AlternativeRevision>()
  for (const alternative of input.alternatives) {
    assertAlternativeRevision(alternative)
    assertSameEnterpriseScope(portfolio, alternative)
    if (alternatives.has(alternative.id.toLowerCase()))
      throw new InvalidInputError('alternatives', '같은 대안 개정을 두 번 제공할 수 없다.')
    alternatives.set(alternative.id.toLowerCase(), alternative)
  }
  const resources = new Map<string, ResourcePoolRevision>()
  for (const resource of input.resources) {
    assertResourcePoolRevision(resource)
    assertSameEnterpriseScope(portfolio, resource)
    if (resource.currency !== portfolio.currency)
      throw new InvalidInputError('resource.currency', '공유 원천은 같은 비교 통화여야 한다.')
    if (
      resources.has(resource.id.toLowerCase()) ||
      !portfolio.resourcePoolRevisionIds.some(
        (id) => id.toLowerCase() === resource.id.toLowerCase(),
      )
    )
      throw new InvalidInputError('resources', '중복 없는 고정 자원 목록이어야 한다.')
    resources.set(resource.id.toLowerCase(), resource)
  }
  if (resources.size !== portfolio.resourcePoolRevisionIds.length)
    throw new InvalidInputError('resources', '고정 자원 개정이 누락됐다.')
  const lines = new Map<string, EnterpriseEconomicCostLine>()
  const overlays = new Map<string, PortfolioWorkflowCostOverlay>()
  for (const overlay of input.workflowCostOverlays ?? []) {
    assertSameEnterpriseScope(portfolio, overlay)
    assertEnterpriseCostValue(overlay.cost, portfolio.currency)
    const choice = choices.find(
      (choice) => choice.id.toLowerCase() === overlay.choiceId.toLowerCase(),
    )
    const alternative = choice && alternatives.get(choice.alternativeRevisionId.toLowerCase())
    if (
      !choice ||
      !alternative ||
      overlays.has(choice.id.toLowerCase()) ||
      overlay.alternativeRevisionId.toLowerCase() !== choice.alternativeRevisionId.toLowerCase() ||
      overlay.alternativePayloadHash !== alternative.payloadHash ||
      overlay.evaluationRunId.toLowerCase() !== choice.evaluationRunId.toLowerCase() ||
      overlay.evaluationFingerprint !== choice.evaluationFingerprint ||
      overlay.currency !== portfolio.currency ||
      !parseEnterpriseDecimal(choice.scale).equals(Decimal.ONE) ||
      Date.parse(choice.startsAt) !== Date.parse(overlay.period.start) ||
      !sameEnterprisePeriod(overlay.period, alternative.period) ||
      !sameEnterprisePeriod(overlay.period, portfolio.period) ||
      !['cash', 'period_cost'].includes(overlay.recognitionBasis)
    )
      throw new InvalidInputError(
        'workflowCostOverlays',
        '원가 overlay는 같은 선택·고정 대안·평가·기간·통화와 규모 1이 필요하며 변경 시 다시 계산해야 한다.',
      )
    overlays.set(
      choice.id.toLowerCase(),
      overlay.tcaInputs.length
        ? overlay
        : {
            ...overlay,
            costScope: 'unknown',
            cost: unknownCost('TCA_SOURCE_UNCONFIRMED', ['workflowTcaSources']),
          },
    )
  }
  const labor = new Map<
    string,
    { roleId: string; period: EnterprisePeriod; value: Decimal | null }
  >()
  const constraints: PortfolioConstraintResult[] = [],
    missingDependencies = new Set<string>()
  const append = (
    id: string,
    status: PortfolioConstraintResult['status'],
    reasonCode: string | null,
  ) => constraints.push({ id, status, reasonCode })
  for (const choice of portfolio.choices)
    if (choice.required && !selectedIds.has(choice.id.toLowerCase()))
      append(choice.id, 'violated', 'REQUIRED_CHOICE_MISSING')
  for (const choice of choices) {
    const alternative = alternatives.get(choice.alternativeRevisionId.toLowerCase())
    if (
      !alternative ||
      alternative.caseRevisionId.toLowerCase() !== choice.caseRevisionId.toLowerCase() ||
      alternative.currency !== portfolio.currency
    )
      throw new InvalidInputError('choice', '같은 안건·통화의 고정 대안 개정이 필요하다.')
    if (
      Date.parse(choice.startsAt) < Date.parse(portfolio.period.start) ||
      Date.parse(choice.startsAt) >= Date.parse(portfolio.period.end)
    )
      append(choice.id, 'violated', 'START_OUTSIDE_REVIEW_PERIOD')
    if (Date.parse(choice.startsAt) !== Date.parse(alternative.period.start))
      append(choice.id, 'unknown', 'START_RECALCULATION_REQUIRED')
    for (const parentId of choice.dependsOnChoiceIds) {
      const parent = portfolio.choices.find(
        (row) => row.id.toLowerCase() === parentId.toLowerCase(),
      )!
      if (!selectedIds.has(parentId.toLowerCase())) {
        missingDependencies.add(parent.id)
        append(choice.id, 'violated', 'DEPENDENCY_NOT_SELECTED')
      } else if (parent.readyAt === null)
        append(choice.id, 'unknown', 'DEPENDENCY_READY_TIME_UNCONFIRMED')
      else if (Date.parse(parent.readyAt) > Date.parse(choice.startsAt))
        append(choice.id, 'violated', 'DEPENDENCY_NOT_READY')
    }
    const scale = parseEnterpriseDecimal(choice.scale)
    for (const component of alternative.components) {
      const human =
        component.humanMinutes === null
          ? null
          : parseEnterpriseDecimal(component.humanMinutes).times(scale)
      const laborKey = component.id.toLowerCase(),
        previousLabor = labor.get(laborKey)
      if (
        previousLabor &&
        (previousLabor.roleId !== choice.laborRoleId ||
          !sameEnterprisePeriod(previousLabor.period, component.period) ||
          (previousLabor.value === null
            ? human !== null
            : human === null || !previousLabor.value.equals(human)))
      )
        throw new InvalidInputError('labor', '같은 원천 인력 시간의 역할·기간·규모가 다르다.')
      labor.set(laborKey, { roleId: choice.laborRoleId, period: component.period, value: human })
      if (!overlays.has(choice.id.toLowerCase()))
        for (const raw of component.costLines) addSourceLine(lines, raw, scale)
    }
    if (
      !overlays.has(choice.id.toLowerCase()) &&
      (alternative.missingCostFields.length > 0 || alternative.costCoverage === 'unknown')
    )
      append(choice.id, 'unknown', 'COST_BOUNDARY_UNCONFIRMED')
    if (overlays.get(choice.id.toLowerCase())?.cost.status === 'unknown')
      append(choice.id, 'unknown', 'COST_UNCONFIRMED')
    if (alternative.qualityRatio === null || alternative.requirementRevisionId === null)
      append(choice.id, 'unknown', 'QUALITY_REQUIREMENT_UNCONFIRMED')
  }
  for (const resource of resources.values()) {
    const explicitlyChosen = choices.some((choice) =>
      alternatives
        .get(choice.alternativeRevisionId.toLowerCase())!
        .components.some(
          (component) =>
            component.target?.type === 'resource' &&
            component.target.resourceRevisionId.toLowerCase() === resource.id.toLowerCase(),
        ),
    )
    if (resource.lifecycle === 'available' || explicitlyChosen)
      for (const line of resource.costLines) addSourceLine(lines, line, Decimal.ONE)
  }
  for (const line of lines.values())
    if (
      line.includedInEconomicEventId !== null &&
      lines.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`)
    )
      throw new InvalidInputError(
        'includedInEconomicEventId',
        '조합에서도 포함 부모와 자식 비용을 동시에 더할 수 없다.',
      )
  const selectedAlternatives = choices.map((choice) =>
    alternatives.get(choice.alternativeRevisionId.toLowerCase())!,
  )
  const scopes = choices.map(
    (choice) =>
      overlays.get(choice.id.toLowerCase())?.costScope ??
      (alternatives.get(choice.alternativeRevisionId.toLowerCase())!.missingCostFields.length > 0
        ? 'unknown'
        : alternatives.get(choice.alternativeRevisionId.toLowerCase())!.costCoverage),
  )
  const costScope = scopes.includes('unknown')
    ? ('unknown' as const)
    : scopes.includes('direct_only')
      ? ('direct_only' as const)
      : ('full_tca' as const)
  const aggregate = (
    basis: EnterpriseRecognitionBasis,
    period?: EnterprisePeriod,
    requiredScope?: 'full_tca' | 'direct_only',
  ): CostValue => {
    const matching = [...lines.values()].filter(
      (line) =>
        line.recognitionBasis === basis &&
        (period === undefined || intersects(line.period, period)),
    )
    if (period !== undefined && matching.some((line) => !periodContained(line.period, period)))
      return unknownCost('PERIOD_BREAKDOWN_UNAVAILABLE', ['cost.period'])
    const overlayCosts = [...overlays.values()].map((overlay) => {
      if (overlay.recognitionBasis !== basis)
        return unknownCost('COST_SCOPE_UNCONFIRMED', [`workflowCost.${basis}`])
      if (
        period &&
        (!intersects(overlay.period, period) || !periodContained(overlay.period, period))
      )
        return unknownCost('PERIOD_BREAKDOWN_UNAVAILABLE', ['workflowCost.period'])
      return scaledCost(
        overlay.cost,
        parseEnterpriseDecimal(
          choices.find((choice) => choice.id.toLowerCase() === overlay.choiceId.toLowerCase())!
            .scale,
        ),
      )
    })
    const events = new Set(matching.map((line) => line.economicEventId.toLowerCase()))
    const parents = new Set(
      matching.flatMap((line) =>
        line.includedInEconomicEventId === null
          ? []
          : [line.includedInEconomicEventId.toLowerCase()],
      ),
    )
    for (const overlay of overlays.values()) {
      if (overlay.recognitionBasis !== basis) continue
      for (const event of new Set(
        overlay.tcaInputs
          .flatMap((pin) => pin.economicEventIds)
          .map((event) => event.toLowerCase()),
      )) {
        if (events.has(event) || parents.has(event))
          return unknownCost('ECONOMIC_EVENT_OVERLAP_UNCONFIRMED', ['economicEventId'])
        events.add(event)
      }
      for (const parent of new Set(
        overlay.tcaInputs
          .flatMap((pin) => pin.includedInEconomicEventIds)
          .map((id) => id.toLowerCase()),
      )) {
        if (
          matching.some((line) => line.economicEventId.toLowerCase() === parent) ||
          [...overlays.values()].some(
            (other) =>
              other !== overlay &&
              other.recognitionBasis === basis &&
              other.tcaInputs.some((pin) =>
                pin.economicEventIds.some((id) => id.toLowerCase() === parent),
              ),
          )
        )
          return unknownCost('ECONOMIC_EVENT_OVERLAP_UNCONFIRMED', ['includedInEconomicEventId'])
        parents.add(parent)
      }
    }
    if (matching.length === 0 && overlayCosts.length === 0)
      return choices.length === 0
        ? calculatedCost(Money.zero(portfolio.currency))
        : unknownCost('COST_SCOPE_UNCONFIRMED', [basis])
    const total = sumCosts([
      ...matching.map((line) =>
        line.inclusion === 'unknown'
          ? unknownCost('INCLUSION_UNCONFIRMED', [line.sourceLineKey])
          : line.cost,
      ),
      ...overlayCosts,
    ])
    if (costScope === 'unknown' || (requiredScope === 'full_tca' && costScope !== 'full_tca')) {
      const fields = [
        ...new Set(
          selectedAlternatives
            .flatMap((alternative) => [
              ...alternative.missingCostFields,
              ...(alternative.costCoverage !== 'full_tca' ? ['costCoverage'] : []),
            ])
            .concat(
              [...overlays.values()].flatMap((overlay) =>
                overlay.costScope === 'full_tca' ? [] : ['workflowCostScope'],
              ),
              total.status === 'unknown' ? [...total.missingFields] : [],
            ),
        ),
      ]
      return unknownCost(
        'COST_BOUNDARY_UNCONFIRMED',
        fields,
        total.status === 'calculated'
          ? total.value
          : total.status === 'unknown'
            ? total.knownPartial
            : undefined,
      )
    }
    return total
  }
  const costs = Object.fromEntries(
    ENTERPRISE_RECOGNITION_BASES.map((basis) => [basis, aggregate(basis)]),
  ) as Record<EnterpriseRecognitionBasis, CostValue>
  const humanTotals = new Map<string, Decimal | null>()
  for (const item of labor.values())
    humanTotals.set(
      item.roleId,
      item.value === null || humanTotals.get(item.roleId) === null
        ? null
        : (humanTotals.get(item.roleId) ?? Decimal.ZERO).plus(item.value),
    )
  const humanMinutesByRole = Object.fromEntries(humanTotals)
  const selectedUsageIds = new Set(
    choices.flatMap((choice) => choice.resourceUsageRevisionIds).map((id) => id.toLowerCase()),
  )
  for (const resource of resources.values())
    summarizeResourceUsage(
      resource,
      input.usages.filter(
        (usage) => usage.poolRevisionId.toLowerCase() === resource.id.toLowerCase(),
      ),
    )
  for (const usage of input.usages) {
    assertSameEnterpriseScope(portfolio, usage)
    if (!resources.has(usage.poolRevisionId.toLowerCase()))
      throw new InvalidInputError('usage.poolRevisionId', '사용 개정은 고정 공유 풀에 속해야 한다.')
  }
  if (new Set(input.usages.map((usage) => usage.id.toLowerCase())).size !== input.usages.length)
    throw new InvalidInputError('usages', '같은 사용 개정을 중복 제공할 수 없다.')
  const usages = input.usages.filter((usage) => selectedUsageIds.has(usage.id.toLowerCase()))
  if (new Set(usages.map((usage) => usage.id.toLowerCase())).size !== selectedUsageIds.size)
    throw new InvalidInputError('usages', '선택한 수요 개정이 누락되거나 중복됐다.')
  for (const constraint of portfolio.constraints) {
    if (
      constraint.kind === 'cash' ||
      constraint.kind === 'period_cost' ||
      constraint.kind === 'commitment'
    ) {
      const cost = aggregate(constraint.kind, constraint.period, constraint.costScope ?? 'full_tca')
      append(
        constraint.id,
        constraint.limit === null || cost.status !== 'calculated'
          ? 'unknown'
          : cost.value.compare(constraint.limit) > 0
            ? 'violated'
            : 'feasible',
        constraint.limit === null
          ? 'LIMIT_UNCONFIRMED'
          : cost.status !== 'calculated'
            ? 'COST_UNCONFIRMED'
            : null,
      )
    } else if (constraint.kind === 'human_minutes') {
      const items = [...labor.values()].filter(
        (item) => item.roleId === constraint.roleId && intersects(item.period, constraint.period),
      )
      const value = items.some(
        (item) => item.value === null || !periodContained(item.period, constraint.period),
      )
        ? null
        : items.reduce((sum, item) => sum.plus(item.value!), Decimal.ZERO)
      append(
        constraint.id,
        constraint.limit === null || value === null
          ? 'unknown'
          : value.compare(parseEnterpriseDecimal(constraint.limit)) > 0
            ? 'violated'
            : 'feasible',
        constraint.limit === null || value === null ? 'LABOR_LIMIT_OR_PERIOD_UNCONFIRMED' : null,
      )
    } else if (constraint.kind === 'capacity') {
      const resource = resources.get(constraint.poolRevisionId.toLowerCase())!
      const summary = summarizeResourceUsage(
        resource,
        usages.filter((usage) => usage.poolRevisionId.toLowerCase() === resource.id.toLowerCase()),
      )
      append(
        constraint.id,
        summary.capacityStatus,
        summary.capacityStatus === 'unknown' ? 'RESOURCE_CAPACITY_UNCONFIRMED' : null,
      )
    } else {
      if (!selectedIds.has(constraint.choiceId.toLowerCase())) continue
      const choice = choices.find(
        (choice) => choice.id.toLowerCase() === constraint.choiceId.toLowerCase(),
      )!
      const value = alternatives.get(choice.alternativeRevisionId.toLowerCase())!.qualityRatio
      append(
        constraint.id,
        value === null || constraint.minimumRatio === null
          ? 'unknown'
          : parseEnterpriseDecimal(value).compare(parseEnterpriseDecimal(constraint.minimumRatio)) <
              0
            ? 'violated'
            : 'feasible',
        value === null || constraint.minimumRatio === null ? 'QUALITY_UNCONFIRMED' : null,
      )
    }
  }
  const status = constraints.some((item) => item.status === 'violated')
    ? 'violated'
    : constraints.some((item) => item.status === 'unknown')
      ? 'unknown'
      : 'feasible'
  return {
    organizationId: portfolio.organizationId,
    dataMode: portfolio.dataMode,
    inputManifest: {
      engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
      portfolioRevisionId: portfolio.id,
      portfolioPayloadHash: portfolio.payloadHash,
      baselineRevisionId: portfolio.baselineRevisionId,
      period: portfolio.period,
      currency: portfolio.currency,
      constraints: portfolio.constraints
        .toSorted((a, b) => (a.id < b.id ? -1 : 1))
        .map((constraint) =>
          constraint.kind === 'cash' ||
          constraint.kind === 'period_cost' ||
          constraint.kind === 'commitment'
            ? {
                ...constraint,
                costScope: constraint.costScope ?? 'full_tca',
                limit:
                  constraint.limit === null
                    ? null
                    : {
                        amount: constraint.limit.amount.toString(),
                        currency: constraint.limit.currency,
                      },
              }
            : constraint.kind === 'human_minutes'
              ? {
                  ...constraint,
                  limit:
                    constraint.limit === null
                      ? null
                      : parseEnterpriseDecimal(constraint.limit).toString(),
                }
              : constraint.kind === 'quality'
                ? {
                    ...constraint,
                    minimumRatio:
                      constraint.minimumRatio === null
                        ? null
                        : parseEnterpriseDecimal(constraint.minimumRatio).toString(),
                  }
                : constraint,
        ),
      choices: choices.map((choice) => ({
        ...choice,
        alternativePayloadHash: alternatives.get(choice.alternativeRevisionId.toLowerCase())!
          .payloadHash,
        dependsOnChoiceIds: [...choice.dependsOnChoiceIds].sort(),
        resourceUsageRevisionIds: [...choice.resourceUsageRevisionIds].sort(),
        scale: parseEnterpriseDecimal(choice.scale).toString(),
        startsAt: choice.startsAt,
      })),
      resourceRevisions: [...resources.values()]
        .toSorted((a, b) => (a.id < b.id ? -1 : 1))
        .map((pool) => ({ id: pool.id, payloadHash: pool.payloadHash })),
      usageRevisions: usages
        .toSorted((a, b) => (a.id < b.id ? -1 : 1))
        .map((usage) => ({ id: usage.id, payloadHash: usage.payloadHash })),
      workflowCostOverlays: [...overlays.values()]
        .toSorted((a, b) => a.choiceId.localeCompare(b.choiceId))
        .map((overlay) => ({ ...overlay, cost: pinnedCost(overlay.cost) })),
    },
    syntheticDependency:
      choices.some(
        (choice) =>
          alternatives.get(choice.alternativeRevisionId.toLowerCase())!.syntheticDependency,
      ) ||
      [...overlays.values()].some((overlay) => overlay.syntheticDependency) ||
      [...resources.values()].some((resource) =>
        resource.costLines.some((line) => line.provenance.syntheticDependency),
      ),
    costs,
    costScope,
    humanMinutesByRole,
    outcomes: choices.map((choice) => ({
      choiceId: choice.id,
      outcome: alternatives.get(choice.alternativeRevisionId.toLowerCase())!.outcome,
    })),
    sourceEconomicEventIds: [
      ...new Set(
        [...lines.values()]
          .map((line) => line.economicEventId)
          .concat(
            [...overlays.values()].flatMap((overlay) =>
              overlay.tcaInputs.flatMap((pin) => pin.economicEventIds),
            ),
          ),
      ),
    ].sort(),
    constraints: constraints.toSorted((a, b) =>
      a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : (a.reasonCode ?? '') < (b.reasonCode ?? '')
            ? -1
            : (a.reasonCode ?? '') > (b.reasonCode ?? '')
              ? 1
              : a.status < b.status
                ? -1
                : a.status > b.status
                  ? 1
                  : 0,
    ),
    status,
    missingDependencyChoiceIds: [...missingDependencies].sort(),
    claimEligibility: {
      optimal: false,
      organizationUnitCost: false,
      technicalSloValidated: false,
      realizedRoi: false,
    },
  }
}
