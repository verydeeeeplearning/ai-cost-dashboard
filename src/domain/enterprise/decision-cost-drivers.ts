import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateApiCost } from '@/domain/services/api-cost'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { assertActualBasis, type ActualCostBasis } from './actuals-comparison'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
} from './context'
import { isCurrencyCode } from '@/domain/value-objects/money'

export const DECISION_COST_DRIVER_POLICY = 'decision-cost-drivers/sequential-api/1'
export const DECISION_COST_DRIVER_ORDER = ['throughput', 'model_mix', 'retry', 'cache'] as const
export type DecisionCostDriver = (typeof DECISION_COST_DRIVER_ORDER)[number]
export interface DecisionCostGraphPin {
  kind:
    | 'decision_fact'
    | 'input_snapshot'
    | 'tca_evaluation'
    | 'public_reference'
    | 'reconciliation'
    | 'policy'
  id: string
  payloadHash: string
}
export interface DecisionApiDriverState {
  requests: string | null
  modelShares: Record<string, string> | null
  retryRequests: Record<string, string> | null
  cachedInputTokens: Record<string, string> | null
}
export interface DecisionApiDriverGroup {
  key: string
  fixedCost: string | null
  retryRepresentation: 'separate' | 'included_in_throughput'
  cacheRepresentation: 'separate' | 'included_in_model_mix'
  models: {
    key: string
    inputTokensPerRequest: string
    outputTokensPerRequest: string
    inputPerMillion: string | null
    outputPerMillion: string | null
    cacheReadPerMillion: string | null
  }[]
  before: DecisionApiDriverState
  after: DecisionApiDriverState
  factorSources: Record<DecisionCostDriver, DecisionCostGraphPin[]>
}
export interface DecisionCostDriverInput {
  currency: string
  opening: { amount: string | null; complete: boolean }
  closing: { amount: string | null; complete: boolean }
  groups: DecisionApiDriverGroup[]
}
const fail = (field: string, message: string): never => {
  throw new InvalidInputError(field, message)
}
const nonnegative = (value: string) => {
  const number = parseEnterpriseDecimal(value)
  if (number.isNegative()) fail('quantity', '수량과 단가는 음수가 될 수 없습니다.')
  return number
}
export function assertDecisionCostGraphPins(values: readonly DecisionCostGraphPin[]) {
  const keys = new Set<string>()
  for (const value of values) {
    const key = `${value.kind}:${value.id}`
    if (
      ![
        'decision_fact',
        'input_snapshot',
        'tca_evaluation',
        'public_reference',
        'reconciliation',
        'policy',
      ].includes(value.kind) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.id) ||
      !/^[a-f0-9]{64}$/.test(value.payloadHash) ||
      keys.has(key)
    )
      fail('pins', '고정 참조의 종류·ID·hash와 중복 여부를 확인해야 합니다.')
    keys.add(key)
  }
}
function validate(group: DecisionApiDriverGroup) {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(group.key) ||
    !['separate', 'included_in_throughput'].includes(group.retryRepresentation) ||
    !['separate', 'included_in_model_mix'].includes(group.cacheRepresentation) ||
    group.models.length === 0 ||
    group.models.length > 100 ||
    new Set(group.models.map((v) => v.key)).size !== group.models.length
  )
    fail('group', '모델 집단과 중복 없는 모델 구성이 필요합니다.')
  if (group.fixedCost !== null) parseEnterpriseDecimal(group.fixedCost)
  const modelKeys = group.models
    .map((v) => v.key)
    .sort()
    .join('|')
  for (const model of group.models) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(model.key))
      fail('model', '모델 키가 필요합니다.')
    for (const value of [
      model.inputTokensPerRequest,
      model.outputTokensPerRequest,
      model.inputPerMillion,
      model.outputPerMillion,
      model.cacheReadPerMillion,
    ])
      if (value !== null) nonnegative(value)
  }
  for (const state of [group.before, group.after]) {
    if (state.requests !== null) nonnegative(state.requests)
    for (const values of [state.modelShares, state.retryRequests, state.cachedInputTokens]) {
      if (values === null) continue
      if (Object.keys(values).sort().join('|') !== modelKeys)
        fail('models', '같은 모델 집단의 값을 명시해야 합니다.')
      Object.values(values).forEach(nonnegative)
    }
    if (
      state.modelShares !== null &&
      !Object.values(state.modelShares)
        .reduce((a, v) => a.plus(nonnegative(v)), Decimal.ZERO)
        .equals(Decimal.ONE)
    )
      fail('shares', '모델 구성 비율 합은 1이어야 합니다.')
  }
  for (const factor of DECISION_COST_DRIVER_ORDER)
    assertDecisionCostGraphPins(group.factorSources[factor])
}
/** 고정 단가는 이전 기간 값입니다. 새 단가·FX·범위 변화는 여기서 임의 요인으로 귀속하지 않습니다. */
function cost(group: DecisionApiDriverGroup, state: DecisionApiDriverState, currency: string) {
  if (
    state.requests === null ||
    state.modelShares === null ||
    group.fixedCost === null ||
    state.cachedInputTokens === null ||
    (group.retryRepresentation === 'separate' && state.retryRequests === null)
  )
    return null
  let total = parseEnterpriseDecimal(group.fixedCost)
  for (const model of group.models) {
    const requests = nonnegative(state.requests)
      .times(nonnegative(state.modelShares[model.key]!))
      .plus(
        group.retryRepresentation === 'separate'
          ? nonnegative(state.retryRequests![model.key]!)
          : Decimal.ZERO,
      )
    const input = requests.times(nonnegative(model.inputTokensPerRequest)),
      output = requests.times(nonnegative(model.outputTokensPerRequest)),
      cached = nonnegative(state.cachedInputTokens[model.key]!)
    if (cached.compare(input) > 0) return null
    const pricing = {
      inputPerMillion:
        model.inputPerMillion === null ? undefined : nonnegative(model.inputPerMillion),
      outputPerMillion:
        model.outputPerMillion === null ? undefined : nonnegative(model.outputPerMillion),
      cache:
        model.cacheReadPerMillion === null
          ? undefined
          : {
              readPerMillion: nonnegative(model.cacheReadPerMillion),
              writePerMillion: Decimal.ZERO,
            },
    }
    // 캐시 수량을 직접 분리해 비율 나눗셈의 반올림과 중복 과금을 피합니다.
    const calculations = [
      calculateApiCost(tokenVolume(input.minus(cached), output), pricing, currency),
      calculateApiCost(tokenVolume(cached, Decimal.ZERO), pricing, currency, {
        cacheReadShare: Decimal.ONE,
        cacheWriteShare: Decimal.ZERO,
        batchShare: Decimal.ZERO,
      }),
    ]
    for (const calculation of calculations) {
      if (calculation.cost.status !== 'calculated') return null
      total = total.plus(calculation.cost.value.amount)
    }
  }
  return total
}
export function decomposeDecisionCostDrivers(raw: DecisionCostDriverInput) {
  const input = structuredClone(raw)
  if (
    !isCurrencyCode(input.currency) ||
    input.groups.length > 100 ||
    new Set(input.groups.map((v) => v.key)).size !== input.groups.length
  )
    fail('input', '통화와 중복 없는 비용 집단이 필요합니다.')
  for (const total of [input.opening, input.closing]) {
    if (typeof total.complete !== 'boolean') fail('complete', '총액의 완전 여부를 명시해야 합니다.')
    if (total.amount !== null) parseEnterpriseDecimal(total.amount)
    if (total.complete && total.amount === null)
      fail('total', '완전한 총액에는 확인된 금액이 필요합니다.')
  }
  input.groups.forEach(validate)
  const states = input.groups.map((v) => structuredClone(v.before))
  const steps = DECISION_COST_DRIVER_ORDER.map((factor) => {
    const groups = input.groups.map((group, index) => {
      const previous = structuredClone(states[index]!),
        sources = group.factorSources[factor]
      const included =
        (factor === 'retry' && group.retryRepresentation === 'included_in_throughput') ||
        (factor === 'cache' && group.cacheRepresentation === 'included_in_model_mix')
      let reasonCode: string | null = included
        ? 'ALREADY_INCLUDED'
        : sources.length === 0
          ? 'SOURCE_UNAVAILABLE'
          : null
      if (reasonCode === null) {
        if (factor === 'throughput') states[index]!.requests = group.after.requests
        if (factor === 'model_mix') {
          states[index]!.modelShares = group.after.modelShares
          if (group.cacheRepresentation === 'included_in_model_mix')
            states[index]!.cachedInputTokens = group.after.cachedInputTokens
        }
        if (factor === 'retry') states[index]!.retryRequests = group.after.retryRequests
        if (factor === 'cache') states[index]!.cachedInputTokens = group.after.cachedInputTokens
      }
      const before = cost(group, previous, input.currency),
        after = cost(group, states[index]!, input.currency)
      if (reasonCode === null && (before === null || after === null))
        reasonCode = 'COUNTERFACTUAL_INPUT_UNAVAILABLE'
      return {
        key: group.key,
        amount: reasonCode === null ? after!.minus(before!).toString() : null,
        reasonCode,
        beforeCost: before?.toString() ?? null,
        afterCost: after?.toString() ?? null,
        before: previous,
        after: structuredClone(states[index]!),
        sources,
      }
    })
    const known = groups.filter((v) => v.amount !== null),
      sum = known.reduce((a, v) => a.plus(parseEnterpriseDecimal(v.amount!)), Decimal.ZERO)
    const missing = groups.some((v) => v.reasonCode !== null && v.reasonCode !== 'ALREADY_INCLUDED')
    return {
      factor,
      amount: !missing && known.length ? sum.toString() : null,
      knownPartial: known.length ? sum.toString() : null,
      reasonCodes: [...new Set(groups.flatMap((v) => (v.reasonCode ? [v.reasonCode] : [])))],
      groups,
    }
  })
  const opening = input.opening.complete ? input.opening.amount : null,
    closing = input.closing.complete ? input.closing.amount : null
  const knownContribution = steps.reduce(
    (a, v) => (v.knownPartial === null ? a : a.plus(parseEnterpriseDecimal(v.knownPartial))),
    Decimal.ZERO,
  )
  const residual =
    opening === null || closing === null
      ? null
      : parseEnterpriseDecimal(closing)
          .minus(parseEnterpriseDecimal(opening))
          .minus(knownContribution)
  return {
    policyVersion: DECISION_COST_DRIVER_POLICY,
    order: DECISION_COST_DRIVER_ORDER,
    currency: input.currency,
    opening,
    closing,
    openingKnownPartial: input.opening.complete ? null : input.opening.amount,
    closingKnownPartial: input.closing.complete ? null : input.closing.amount,
    steps,
    knownContribution: knownContribution.toString(),
    residual: residual?.toString() ?? null,
    reconstructedClosing:
      residual === null
        ? null
        : parseEnterpriseDecimal(opening!).plus(knownContribution).plus(residual).toString(),
    residualMeaning: 'unattributed' as const,
    causalAttribution: false as const,
    comparisonAvailable: opening !== null && closing !== null,
  }
}

export interface DecisionCostTrendPoint extends ActualCostBasis {
  key: string
  kind: 'observed' | 'forecast' | 'budget'
  representation: 'reported_cost' | 'invoiced_cost' | 'usage_estimate' | 'forecast' | 'budget'
  coveredPeriod: EnterprisePeriod
  dataThrough: string | null
  amount: string | null
  complete: boolean
  pins: DecisionCostGraphPin[]
}
export function decisionCostTrend(raw: readonly DecisionCostTrendPoint[]) {
  if (raw.length > 366 || new Set(raw.map((v) => v.key)).size !== raw.length)
    fail('points', '기간 지점은 중복 없이 366개까지 허용합니다.')
  const points = structuredClone(raw)
  return points.map((point) => {
    assertActualBasis(point)
    assertEnterprisePeriod(point.coveredPeriod)
    assertDecisionCostGraphPins(point.pins)
    if (
      !point.key.trim() ||
      typeof point.complete !== 'boolean' ||
      !['observed', 'forecast', 'budget'].includes(point.kind) ||
      point.pins.length === 0 ||
      (point.complete && point.amount === null)
    )
      fail('point', '기간 지점에는 상태와 고정 근거가 필요합니다.')
    if (point.amount !== null) parseEnterpriseDecimal(point.amount)
    if (
      point.kind === 'observed'
        ? !['reported_cost', 'invoiced_cost', 'usage_estimate'].includes(point.representation)
        : point.representation !== point.kind
    )
      fail('representation', '청구·사용량 추정·전망·예산의 표시 기준을 구분해야 합니다.')
    if (
      point.period.timeZone !== point.coveredPeriod.timeZone ||
      Date.parse(point.coveredPeriod.start) < Date.parse(point.period.start) ||
      Date.parse(point.coveredPeriod.end) > Date.parse(point.period.end)
    )
      fail('period', '관측·전망 구간은 고정 기간 안에 있어야 합니다.')
    if (point.kind === 'observed') {
      // 고정 원천 기간과 수집 범위 끝은 별개이며, 미확인 수집 끝을 캡처 시각으로 채우지 않습니다.
      if (point.dataThrough !== null) {
        assertEnterpriseTimestamp(point.dataThrough, 'dataThrough')
        if (Date.parse(point.dataThrough) < Date.parse(point.coveredPeriod.end))
          fail('dataThrough', '도착 기준 이후의 기간을 관측으로 표시할 수 없습니다.')
      }
    } else if (point.dataThrough !== null)
      fail('dataThrough', '전망·예산에는 관측 도착시각을 붙이지 않습니다.')
    if (
      points.some(
        (other) =>
          other.key !== point.key &&
          (other.kind === point.kind || (other.kind !== 'budget' && point.kind !== 'budget')) &&
          other.organizationId === point.organizationId &&
          other.dataMode === point.dataMode &&
          other.serviceId === point.serviceId &&
          other.currency === point.currency &&
          other.recognitionBasis === point.recognitionBasis &&
          other.scopeKey === point.scopeKey &&
          Date.parse(other.coveredPeriod.start) < Date.parse(point.coveredPeriod.end) &&
          Date.parse(point.coveredPeriod.start) < Date.parse(other.coveredPeriod.end),
      )
    )
      fail('period', '같은 비용 범위의 기간을 중복 표시할 수 없습니다.')
    return {
      ...point,
      amount: point.complete ? point.amount : null,
      knownPartial: point.complete ? null : point.amount,
      partialPeriod:
        point.coveredPeriod.start !== point.period.start ||
        point.coveredPeriod.end !== point.period.end,
    }
  })
}
