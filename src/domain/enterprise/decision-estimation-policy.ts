import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { isCurrencyCode } from '@/domain/value-objects/money'
import { rankByCost, type CostValue } from '@/domain/value-objects/cost-value'
import { assertEnterpriseCostValue } from './alternative'
import { assertEnterpriseText } from './business-service'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'

type Level = 'low' | 'base' | 'high'
interface EstimationBasis {
  readonly kind: 'scenario_range' | 'source_range' | 'statistical_interval'
  readonly referenceId: string
  readonly referenceHash: string
  readonly sourceRef: string
  readonly sampleSize?: number
  readonly method?: string
  readonly confidenceLevel?: string
  readonly populationId?: string
}
export interface DecisionEstimationParameter {
  readonly id: string
  readonly label: string
  readonly unit: string
  readonly reason: string
  readonly values: Readonly<Record<Level, string | null>>
  readonly validDomain: { readonly min: string | null; readonly max: string | null }
  readonly basis: EstimationBasis | null
}
export interface DecisionVerificationCheck {
  readonly id: string
  readonly question: string
  readonly ownerRole: string
  readonly method: string
  readonly parameterIds: readonly string[]
  readonly mandatory: boolean
  readonly category: 'cost_input' | 'quality' | 'security' | 'capacity' | 'other'
  readonly resolution: 'satisfied' | 'violated' | 'unconfirmed' | 'not_applicable' | 'restricted'
  readonly effort: { readonly days: string | null; readonly cost: string | null }
}
export interface DecisionEstimationPolicy extends EnterpriseScope {
  readonly id: string
  readonly contentHash: string
  readonly syntheticDependency: boolean
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly costScope: 'direct_only' | 'full_tca'
  readonly baselineAlternativeId: string
  readonly alternativeIds: readonly string[]
  readonly parameters: readonly DecisionEstimationParameter[]
  readonly scenarios: readonly {
    readonly id: string
    readonly selections: Readonly<Record<string, Level>>
  }[]
  readonly couplingRules: readonly {
    readonly id: string
    readonly parameterIds: readonly string[]
    readonly allowedTuples: readonly (readonly Level[])[]
  }[]
  readonly checks: readonly DecisionVerificationCheck[]
}
export interface ResolvedDecisionScenario {
  readonly id: string
  readonly state: 'ready' | 'unknown'
  readonly values: Readonly<Record<string, string | null>>
  readonly missingParameterIds: readonly string[]
}
export interface DecisionScenarioResult {
  readonly scenarioId: string
  readonly engineVersion: string
  readonly fixedInputManifestHash: string
  readonly inputManifestHash: string
  readonly syntheticDependency: boolean
  readonly alternatives: readonly {
    readonly id: string
    readonly cost: CostValue
    readonly costScope: 'direct_only' | 'full_tca' | 'unknown'
    readonly costComparison: 'comparable' | 'different' | 'unknown'
  }[]
}
function invalid(field: string): never {
  throw new InvalidInputError(
    field,
    '추정의 고정 근거·적용 범위·시나리오 조합과 확인 항목을 점검해야 합니다.',
  )
}
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function ids(values: readonly string[], field: string) {
  if (new Set(values).size !== values.length) invalid(field)
  values.forEach((v) => assertEnterpriseText(v, field, 200))
}
function fixed(id: string, hash: string) {
  assertEnterpriseText(id, 'referenceId', 200)
  if (/^(latest|current|head)$/i.test(id.trim()) || !/^[a-f0-9]{64}$/.test(hash))
    invalid('fixedReference')
}
function nonnegative(value: string, field: string) {
  const d = parseEnterpriseDecimal(value, field)
  if (d.isNegative()) invalid(field)
  return d
}
/** 미확인 값을 0이나 임의 범위로 바꾸지 않고 선언한 조합만 계산 대상으로 만듭니다. */
export function prepareDecisionEstimation(input: DecisionEstimationPolicy) {
  const policy = structuredClone(input)
  assertEnterpriseScope(policy)
  assertEnterprisePeriod(policy.period)
  fixed(policy.id, policy.contentHash)
  if (
    !isCurrencyCode(policy.currency) ||
    !['direct_only', 'full_tca'].includes(policy.costScope) ||
    typeof policy.syntheticDependency !== 'boolean' ||
    policy.alternativeIds.length < 2 ||
    policy.alternativeIds.length > 100 ||
    policy.parameters.length === 0 ||
    policy.parameters.length > 32 ||
    policy.scenarios.length === 0 ||
    policy.scenarios.length > 100 ||
    policy.checks.length > 200 ||
    policy.couplingRules.length > 100
  )
    invalid('supportLimit')
  ids(policy.alternativeIds, 'alternativeId')
  ids(
    policy.parameters.map((v) => v.id),
    'parameterId',
  )
  ids(
    policy.scenarios.map((v) => v.id),
    'scenarioId',
  )
  ids(
    policy.checks.map((v) => v.id),
    'checkId',
  )
  ids(
    policy.couplingRules.map((v) => v.id),
    'couplingId',
  )
  if (!policy.alternativeIds.includes(policy.baselineAlternativeId))
    invalid('baselineAlternativeId')
  const parameters = new Map(policy.parameters.map((v) => [v.id, v]))
  for (const parameter of policy.parameters) {
    for (const key of ['label', 'unit', 'reason'] as const)
      assertEnterpriseText(parameter[key], key, 1000)
    const entries = (['low', 'base', 'high'] as const).map((key) =>
      parameter.values[key] === null ? null : parseEnterpriseDecimal(parameter.values[key], key),
    )
    const known = entries.filter((v): v is Decimal => v !== null)
    if (known.some((v, index) => index > 0 && v.compare(known[index - 1]!) < 0))
      invalid('rangeOrder')
    const min =
        parameter.validDomain.min === null
          ? null
          : parseEnterpriseDecimal(parameter.validDomain.min),
      max =
        parameter.validDomain.max === null
          ? null
          : parseEnterpriseDecimal(parameter.validDomain.max)
    if (
      (min && max && min.compare(max) > 0) ||
      known.some((v) => (min && v.compare(min) < 0) || (max && v.compare(max) > 0))
    )
      invalid('validDomain')
    const basis = parameter.basis
    if (known.length && !basis) invalid('rangeBasis')
    if (basis) {
      fixed(basis.referenceId, basis.referenceHash)
      assertEnterpriseText(basis.sourceRef, 'sourceRef', 1000)
      if (!['scenario_range', 'source_range', 'statistical_interval'].includes(basis.kind))
        invalid('rangeBasis')
      if (basis.kind === 'statistical_interval') {
        const confidence = nonnegative(basis.confidenceLevel ?? '0', 'confidenceLevel')
        if (
          !Number.isSafeInteger(basis.sampleSize) ||
          basis.sampleSize! < 2 ||
          !confidence.isPositive() ||
          confidence.compare(Decimal.ONE) >= 0
        )
          invalid('statisticalInterval')
        assertEnterpriseText(basis.method ?? '', 'method', 1000)
        assertEnterpriseText(basis.populationId ?? '', 'populationId', 200)
      } else if (
        basis.sampleSize !== undefined ||
        basis.confidenceLevel !== undefined ||
        basis.method !== undefined ||
        basis.populationId !== undefined
      )
        invalid('statisticalMetadata')
    }
  }
  for (const check of policy.checks) {
    for (const key of ['question', 'ownerRole', 'method'] as const)
      assertEnterpriseText(check[key], key, 1000)
    ids(check.parameterIds, 'checkParameterId')
    if (
      check.parameterIds.some((id) => !parameters.has(id)) ||
      typeof check.mandatory !== 'boolean' ||
      !['cost_input', 'quality', 'security', 'capacity', 'other'].includes(check.category) ||
      !['satisfied', 'violated', 'unconfirmed', 'not_applicable', 'restricted'].includes(
        check.resolution,
      )
    )
      invalid('check')
    if (check.effort.days !== null) nonnegative(check.effort.days, 'days')
    if (check.effort.cost !== null) nonnegative(check.effort.cost, 'confirmationCost')
  }
  for (const group of policy.couplingRules) {
    ids(group.parameterIds, 'couplingParameterId')
    if (
      group.parameterIds.length < 2 ||
      group.parameterIds.some((id) => !parameters.has(id)) ||
      !group.allowedTuples.length ||
      group.allowedTuples.length > 100 ||
      group.allowedTuples.some(
        (tuple) =>
          tuple.length !== group.parameterIds.length ||
          tuple.some((v) => !['low', 'base', 'high'].includes(v)),
      )
    )
      invalid('couplingRule')
  }
  const scenarios = policy.scenarios.map((scenario): ResolvedDecisionScenario => {
    if (
      Object.keys(scenario.selections).length !== parameters.size ||
      Object.entries(scenario.selections).some(
        ([id, value]) => !parameters.has(id) || !['low', 'base', 'high'].includes(value),
      )
    )
      invalid('scenarioSelections')
    for (const group of policy.couplingRules)
      if (
        !group.allowedTuples.some((tuple) =>
          group.parameterIds.every((id, index) => scenario.selections[id] === tuple[index]),
        )
      )
        invalid('incompatibleScenario')
    const values = Object.fromEntries(
      policy.parameters
        .toSorted((a, b) => order(a.id, b.id))
        .map((parameter) => {
          const value = parameter.values[scenario.selections[parameter.id]!]
          return [parameter.id, value === null ? null : parseEnterpriseDecimal(value).toString()]
        }),
    )
    const missingParameterIds = Object.keys(values).filter((id) => values[id] === null)
    return {
      id: scenario.id,
      state: missingParameterIds.length ? 'unknown' : 'ready',
      values,
      missingParameterIds,
    }
  })
  return { policy, scenarios }
}
type Prepared = ReturnType<typeof prepareDecisionEstimation>
export function assessDecisionEstimation(
  prepared: Prepared,
  results: readonly DecisionScenarioResult[],
) {
  // 준비 결과를 받은 경우에도 원래 정책을 다시 검사합니다.
  const { policy, scenarios: points } = prepareDecisionEstimation(prepared.policy)
  ids(
    results.map((v) => v.scenarioId),
    'resultScenarioId',
  )
  const engines = new Set(results.map((v) => v.engineVersion))
  if (engines.size > 1 || new Set(results.map((v) => v.fixedInputManifestHash)).size > 1)
    invalid('mixedEngineOrFixedInputs')
  const resultsById = new Map(results.map((v) => [v.scenarioId, v]))
  for (const result of results) {
    if (
      !points.some((v) => v.id === result.scenarioId && v.state === 'ready') ||
      typeof result.syntheticDependency !== 'boolean'
    )
      invalid('resultScenario')
    assertEnterpriseText(result.engineVersion, 'engineVersion', 200)
    if (
      !/^[a-f0-9]{64}$/.test(result.inputManifestHash) ||
      !/^[a-f0-9]{64}$/.test(result.fixedInputManifestHash)
    )
      invalid('inputManifestHash')
    ids(
      result.alternatives.map((v) => v.id),
      'resultAlternativeId',
    )
    if (
      result.alternatives.length !== policy.alternativeIds.length ||
      result.alternatives.some((v) => !policy.alternativeIds.includes(v.id))
    )
      invalid('resultAlternatives')
    for (const alternative of result.alternatives) {
      assertEnterpriseCostValue(alternative.cost, policy.currency)
      if (
        !['direct_only', 'full_tca', 'unknown'].includes(alternative.costScope) ||
        !['comparable', 'different', 'unknown'].includes(alternative.costComparison)
      )
        invalid('costComparison')
    }
  }
  const scenarios = points
    .map((point) => {
      const result = resultsById.get(point.id)
      const alternatives = policy.alternativeIds.toSorted(order).map((id) => {
        const row = result?.alternatives.find((v) => v.id === id)
        return {
          id,
          cost: row?.cost ?? null,
          costScope: row?.costScope ?? 'unknown',
          costComparison: row?.costComparison ?? 'unknown',
        }
      })
      const comparable =
        point.state === 'ready' &&
        result !== undefined &&
        alternatives.every(
          (v) =>
            v.cost?.status === 'calculated' &&
            v.costScope === policy.costScope &&
            v.costComparison === 'comparable',
        )
      const ranking = comparable
        ? rankByCost(alternatives.map((v) => ({ key: v.id, cost: v.cost! }))).ranked
        : []
      const leaderIds = comparable
        ? ranking
            .filter((v) => v.rank === 1)
            .map((v) => v.key)
            .toSorted(order)
        : null
      const baseline = alternatives.find((v) => v.id === policy.baselineAlternativeId)?.cost
      const differences =
        comparable && baseline?.status === 'calculated'
          ? alternatives
              .filter((v) => v.id !== policy.baselineAlternativeId)
              .map((v) => ({
                alternativeId: v.id,
                value: (v.cost as Extract<CostValue, { status: 'calculated' }>).value.minus(
                  baseline.value,
                ),
              }))
          : []
      return {
        ...point,
        alternatives,
        leaderIds,
        differences,
        ranking: ranking.map((v) => ({ alternativeId: v.key, rank: v.rank })),
        inputManifestHash: result?.inputManifestHash ?? null,
      }
    })
    .toSorted((a, b) => order(a.id, b.id))
  const complete = scenarios.every((v) => v.leaderIds !== null)
  const sameLeaders =
    complete &&
    scenarios.every((v) => JSON.stringify(v.leaderIds) === JSON.stringify(scenarios[0]!.leaderIds))
  const stability = {
    status: !complete
      ? ('unknown' as const)
      : sameLeaders
        ? ('same_at_evaluated_points' as const)
        : ('changes_at_evaluated_points' as const),
    leaderIds: sameLeaders ? scenarios[0]!.leaderIds : [],
    scope: 'configured_scenarios_only' as const,
  }
  const influences = new Map(
    policy.parameters.map((v) => [
      v.id,
      {
        parameterId: v.id,
        isolatedSwitch: false,
        jointSwitch: false,
        maximumDifferenceChange: null as string | null,
      },
    ]),
  )
  const switches: {
    kind: 'observed_scenario_change'
    scenarioIds: readonly string[]
    parameterIds: readonly string[]
    fromLeaderIds: readonly string[]
    toLeaderIds: readonly string[]
  }[] = []
  for (let i = 0; i < scenarios.length; i++)
    for (let j = i + 1; j < scenarios.length; j++) {
      const a = scenarios[i]!,
        b = scenarios[j]!
      if (a.leaderIds === null || b.leaderIds === null) continue
      const changed = policy.parameters
        .filter((v) => a.values[v.id] !== b.values[v.id])
        .map((v) => v.id)
        .toSorted(order)
      if (
        !changed.length &&
        a.alternatives.some((row) => {
          const other = b.alternatives.find((v) => v.id === row.id)!
          return (
            row.cost?.status === 'calculated' &&
            other.cost?.status === 'calculated' &&
            !row.cost.value.equals(other.cost.value)
          )
        })
      )
        invalid('inconsistentSamePoint')
      const switched = JSON.stringify(a.leaderIds) !== JSON.stringify(b.leaderIds)
      if (switched)
        switches.push({
          kind: 'observed_scenario_change',
          scenarioIds: [a.id, b.id],
          parameterIds: changed,
          fromLeaderIds: a.leaderIds,
          toLeaderIds: b.leaderIds,
        })
      for (const id of changed) {
        const influence = influences.get(id)!
        if (switched) {
          if (changed.length === 1) influence.isolatedSwitch = true
          else influence.jointSwitch = true
        }
        if (changed.length === 1)
          for (const delta of a.differences) {
            let amount = delta.value.minus(
              b.differences.find((v) => v.alternativeId === delta.alternativeId)!.value,
            ).amount
            if (amount.isNegative()) amount = amount.times(Decimal.fromInteger(-1))
            if (
              influence.maximumDifferenceChange === null ||
              amount.compare(Decimal.parse(influence.maximumDifferenceChange)) > 0
            )
              influence.maximumDifferenceChange = amount.toString()
          }
      }
    }
  const differenceRanges = policy.alternativeIds
    .filter((id) => id !== policy.baselineAlternativeId)
    .toSorted(order)
    .flatMap((id) => {
      const values = scenarios.flatMap((v) =>
        v.differences.filter((d) => d.alternativeId === id).map((d) => d.value),
      )
      if (values.length !== scenarios.length) return []
      return [
        {
          alternativeId: id,
          minimum: values.reduce((a, b) => (a.compare(b) <= 0 ? a : b)).amount.toString(),
          maximum: values.reduce((a, b) => (a.compare(b) >= 0 ? a : b)).amount.toString(),
          currency: policy.currency,
          interpretation: 'scenario_range' as const,
        },
      ]
    })
  const verificationPriority = policy.checks
    .filter((v) => !['satisfied', 'not_applicable'].includes(v.resolution))
    .map((check) => {
      const related = check.parameterIds.map((id) => influences.get(id)!)
      const priorityReason = check.mandatory
        ? 'mandatory_condition'
        : related.some((v) => v.isolatedSwitch)
          ? 'isolated_rank_change'
          : related.some((v) => v.jointSwitch)
            ? 'joint_rank_change'
            : related.some((v) => v.maximumDifferenceChange === null)
              ? 'unquantified_input'
              : 'cost_variation'
      const impacts =
        check.resolution === 'restricted'
          ? []
          : related.flatMap((v) =>
              v.maximumDifferenceChange === null ? [] : [Decimal.parse(v.maximumDifferenceChange)],
            )
      const impact = impacts.length
        ? impacts.reduce((a, b) => (a.compare(b) >= 0 ? a : b)).toString()
        : null
      return {
        ...check,
        priorityReason,
        maximumDifferenceChange: impact,
        currency: policy.currency,
      }
    })
  const ranks = [
    'mandatory_condition',
    'isolated_rank_change',
    'joint_rank_change',
    'unquantified_input',
    'cost_variation',
  ]
  const optional = (a: string | null, b: string | null, descending = false) =>
    a === null
      ? b === null
        ? 0
        : 1
      : b === null
        ? -1
        : Decimal.parse(a).compare(Decimal.parse(b)) * (descending ? -1 : 1)
  verificationPriority.sort(
    (a, b) =>
      ranks.indexOf(a.priorityReason) - ranks.indexOf(b.priorityReason) ||
      optional(a.maximumDifferenceChange, b.maximumDifferenceChange, true) ||
      optional(a.effort.days, b.effort.days) ||
      optional(a.effort.cost, b.effort.cost) ||
      order(a.id, b.id),
  )
  const required = policy.checks.filter((v) => v.mandatory)
  const requiredConditionsStatus =
    required.length === 0
      ? ('not_configured' as const)
      : required.every((v) => ['satisfied', 'not_applicable'].includes(v.resolution))
        ? ('satisfied' as const)
        : ('unconfirmed' as const)
  return {
    engineVersion: 'decision-estimation-policy/1' as const,
    policyId: policy.id,
    policyHash: policy.contentHash,
    scenarios,
    stability,
    switches,
    differenceRanges,
    parameterInfluence: [...influences.values()].toSorted((a, b) =>
      order(a.parameterId, b.parameterId),
    ),
    verificationPriority,
    readinessScope: 'declared_conditions_only' as const,
    requiredConditionsStatus,
    requiredConditionsReady: requiredConditionsStatus === 'satisfied',
    selectionRecommended: false as const,
    syntheticDependency: policy.syntheticDependency || results.some((v) => v.syntheticDependency),
    expectedInformationValue: null,
  }
}
