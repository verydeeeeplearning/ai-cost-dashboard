import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  calculatedCost,
  unknownCost,
  notApplicableCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'

export const SUPPORT_CHARGE_VERSION = 'support-charge/1' as const
export const SUPPORT_CHARGE_LIMITS = Object.freeze({
  lines: 10000,
  tiers: 1000,
  dependencies: 100000,
})
const scale = 10n ** 12n
const exactDenominator = scale * scale

interface PolicyBase {
  readonly version: 1
  readonly currency: string
  readonly rateBasis: 'list' | 'contract' | 'declared_assumption'
  /** 기본료를 더하지 않고 산정액과 비교하는 하한입니다. */
  readonly minimumAmount: string | null
  readonly maximumAmount: string | null
}
export interface SupportChargeTier {
  /** volume은 상한과 같은 모수까지 이 구간을 적용합니다. 마지막 구간만 null입니다. */
  readonly upTo: string | null
  /** 0.1은 10%입니다. 백분율·표시 단위를 암묵적으로 환산하지 않습니다. */
  readonly rate: string
}
export type SupportChargePolicy =
  | (PolicyBase & { readonly kind: 'fixed'; readonly amount: string })
  | (PolicyBase & { readonly kind: 'rate'; readonly rate: string })
  | (PolicyBase & {
      readonly kind: 'graduated' | 'volume'
      readonly tiers: readonly SupportChargeTier[]
    })

/** 모수 금액은 호출자가 현재 권리와 고정 개정을 대사하고 같은 인식 기준으로 산정한 값입니다. */
export interface SupportChargeBaseLine extends EnterpriseScope {
  readonly lineId: string
  readonly currency: string
  readonly unit: 'money'
  readonly period: EnterprisePeriod
  readonly cost: CostValue
  /** 순환을 검증할 수 있도록 관련 지원 행의 전이 의존 그래프를 함께 전달합니다. */
  readonly dependsOnLineIds: readonly string[]
}
export interface SupportChargeInput extends EnterpriseScope {
  readonly supportLineId: string
  readonly currency: string
  readonly period: EnterprisePeriod
  readonly baseLineIds: readonly string[]
  readonly lines: readonly SupportChargeBaseLine[]
  readonly policy: SupportChargePolicy
}
export interface SupportChargeSegment {
  readonly quantity: string
  readonly rate: string
  /** 반올림 전 곱입니다. 표시 반올림된 각 구간을 다시 합산하지 않습니다. */
  readonly exactAmount: { readonly numerator: string; readonly denominator: string }
}
export interface SupportChargeResult {
  readonly formulaVersion: typeof SUPPORT_CHARGE_VERSION
  readonly policy: SupportChargePolicy
  readonly base: CostValue
  readonly cost: CostValue
  readonly includedBaseLineIds: readonly string[]
  readonly excludedBaseLineIds: readonly string[]
  readonly segments: readonly SupportChargeSegment[]
  readonly appliedMinimum: boolean
  readonly appliedMaximum: boolean
}

function invalid(field: string, message: string): never {
  throw new InvalidInputError(field, message)
}
function id(value: string, field: string): string {
  assertEnterpriseUuid(value, field)
  return value.toLowerCase()
}
function decimal(value: string, field: string): Decimal {
  const parsed = parseEnterpriseDecimal(value, field)
  if (parsed.isNegative()) invalid(field, '지원료 정책의 금액·요율·구간은 음수일 수 없다.')
  return parsed
}
function units(value: Decimal): bigint {
  return BigInt(value.toFixed(12).replace('.', ''))
}
function fromUnits(value: bigint): Decimal {
  const negative = value < 0n
  const absolute = negative ? -value : value
  return Decimal.parse(
    (negative ? '-' : '') +
      String(absolute / scale) +
      '.' +
      String(absolute % scale).padStart(12, '0'),
  )
}
function roundExact(numerator: bigint): Decimal {
  let quotient = numerator / scale
  const twice = (numerator % scale) * 2n
  if (twice > scale || (twice === scale && quotient % 2n !== 0n)) quotient++
  return fromUnits(quotient)
}
export function normalizeSupportChargePolicy(policy: SupportChargePolicy): SupportChargePolicy {
  if (
    policy.version !== 1 ||
    !isCurrencyCode(policy.currency) ||
    !['list', 'contract', 'declared_assumption'].includes(policy.rateBasis)
  )
    invalid('policy', '지원료 정책 버전·통화·가격 기준을 명시해야 한다.')
  const minimum =
    policy.minimumAmount === null ? null : decimal(policy.minimumAmount, 'minimumAmount')
  const maximum =
    policy.maximumAmount === null ? null : decimal(policy.maximumAmount, 'maximumAmount')
  if (minimum && maximum && minimum.compare(maximum) > 0)
    invalid('maximumAmount', '지원료 상한은 하한보다 작을 수 없다.')
  const common = {
    version: 1 as const,
    currency: policy.currency,
    rateBasis: policy.rateBasis,
    minimumAmount: minimum?.toString() ?? null,
    maximumAmount: maximum?.toString() ?? null,
  }
  if (policy.kind === 'fixed')
    return { ...common, kind: 'fixed', amount: decimal(policy.amount, 'amount').toString() }
  if (policy.kind === 'rate')
    return { ...common, kind: 'rate', rate: decimal(policy.rate, 'rate').toString() }
  if (policy.kind !== 'graduated' && policy.kind !== 'volume')
    invalid('kind', '지원료의 정액·요율·graduated·volume 정책을 명시해야 한다.')
  if (
    !Array.isArray(policy.tiers) ||
    !policy.tiers.length ||
    policy.tiers.length > SUPPORT_CHARGE_LIMITS.tiers
  )
    invalid('tiers', '지원료 구간의 수가 지원 범위 안에 있어야 한다.')
  let previous = Decimal.ZERO
  const tiers = policy.tiers.map((tier, index) => {
    const rate = decimal(tier.rate, 'tiers.rate').toString()
    if (tier.upTo === null) {
      if (index !== policy.tiers.length - 1)
        invalid('tiers.upTo', '무한 상한은 마지막 구간에만 지정한다.')
      return { upTo: null, rate }
    }
    const upper = decimal(tier.upTo, 'tiers.upTo')
    if (upper.compare(previous) <= 0 || index === policy.tiers.length - 1)
      invalid('tiers.upTo', '구간 상한은 증가하고 마지막 구간은 무한 상한이어야 한다.')
    previous = upper
    return { upTo: upper.toString(), rate }
  })
  return { ...common, kind: policy.kind, tiers }
}
function assertLine(input: SupportChargeInput, line: SupportChargeBaseLine): void {
  assertSameEnterpriseScope(input, line)
  assertEnterprisePeriod(line.period)
  if (
    line.currency !== input.currency ||
    line.unit !== 'money' ||
    Date.parse(line.period.start) !== Date.parse(input.period.start) ||
    Date.parse(line.period.end) !== Date.parse(input.period.end) ||
    line.period.timeZone !== input.period.timeZone
  )
    invalid('lines', '지원료 모수의 기간·시간대·통화·금액 단위가 일치해야 한다.')
  const cost = line.cost
  if (!cost || !['calculated', 'unknown', 'not_applicable'].includes(cost.status))
    invalid('lines.cost', '모수 금액의 계산·미산정·적용 불가 상태가 필요하다.')
  const known =
    cost.status === 'calculated'
      ? cost.value
      : cost.status === 'unknown'
        ? cost.knownPartial
        : undefined
  if (
    (cost.status === 'calculated' && !(known instanceof Money)) ||
    (known !== undefined &&
      (!(known instanceof Money) ||
        !(known.amount instanceof Decimal) ||
        known.currency !== input.currency))
  )
    invalid('lines.cost', '모수 금액은 같은 통화의 Money여야 한다.')
  if (cost.status === 'unknown') {
    if (
      !Array.isArray(cost.missingFields) ||
      !cost.missingFields.every((field) => typeof field === 'string')
    )
      invalid('lines.cost', '미산정 모수의 누락 항목이 필요하다.')
    unknownCost(cost.reasonCode, cost.missingFields)
  }
  if (cost.status === 'not_applicable') notApplicableCost(cost.reasonCode)
}
function graphMissing(
  root: string,
  selected: readonly string[],
  lines: ReadonlyMap<string, SupportChargeBaseLine>,
): string[] {
  const children = (key: string) =>
    key === root
      ? selected
      : lines.get(key)?.dependsOnLineIds.map((ref) => id(ref, 'dependsOnLineIds'))
  const state = new Map<string, number>([[root, 1]])
  const stack: { key: string; next: number; children: readonly string[] }[] = [
    { key: root, next: 0, children: selected },
  ]
  const missing = new Set<string>()
  while (stack.length) {
    const current = stack.at(-1)!
    if (current.next === current.children.length) {
      state.set(current.key, 2)
      stack.pop()
      continue
    }
    const key = current.children[current.next++]!
    if (state.get(key) === 1)
      invalid('dependsOnLineIds', '지원료는 자기 자신이나 순환하는 비용 모수를 참조할 수 없다.')
    if (state.get(key) === 2) continue
    const dependencies = children(key)
    if (!dependencies) {
      missing.add(key)
      state.set(key, 2)
      continue
    }
    state.set(key, 1)
    stack.push({ key, next: 0, children: dependencies })
  }
  return [...missing].sort()
}

/** 과거 recurring-cost를 변경하지 않는 신규 지원료 계산입니다. 저장·FX·권한은 호출자의 책임입니다. */
export function calculateSupportCharge(input: SupportChargeInput): SupportChargeResult {
  assertEnterpriseScope(input)
  assertEnterprisePeriod(input.period)
  const root = id(input.supportLineId, 'supportLineId')
  if (!isCurrencyCode(input.currency))
    invalid('currency', '지원료 통화는 유효한 통화 코드여야 한다.')
  const policy = normalizeSupportChargePolicy(input.policy)
  if (policy.currency !== input.currency)
    invalid('policy.currency', '지원료 정책과 모수의 통화가 일치해야 한다.')
  if (
    !Array.isArray(input.lines) ||
    !Array.isArray(input.baseLineIds) ||
    input.lines.length > SUPPORT_CHARGE_LIMITS.lines ||
    input.baseLineIds.length > SUPPORT_CHARGE_LIMITS.lines
  )
    invalid('lines', '지원료 모수 행의 수가 지원 범위 안에 있어야 한다.')
  const selected = input.baseLineIds.map((value) => id(value, 'baseLineIds')).sort()
  if (new Set(selected).size !== selected.length)
    invalid('baseLineIds', '같은 모수 행을 중복 지정할 수 없다.')
  const lines = new Map<string, SupportChargeBaseLine>()
  let dependencyCount = 0
  for (const line of input.lines) {
    assertLine(input, line)
    const key = id(line.lineId, 'lineId')
    if (key === root || lines.has(key))
      invalid('lineId', '지원료 출력 행이나 중복 행을 모수 목록에 넣을 수 없다.')
    if (!Array.isArray(line.dependsOnLineIds))
      invalid('dependsOnLineIds', '비용 모수의 의존 행 목록이 필요하다.')
    dependencyCount += line.dependsOnLineIds.length
    if (dependencyCount > SUPPORT_CHARGE_LIMITS.dependencies)
      invalid('dependsOnLineIds', '비용 의존 관계의 수가 지원 범위 안에 있어야 한다.')
    line.dependsOnLineIds.forEach((ref: string) => id(ref, 'dependsOnLineIds'))
    lines.set(key, line)
  }
  const selectedSet = new Set(selected)
  const excluded = [...lines.keys()].filter((key) => !selectedSet.has(key)).sort()
  const common = {
    formulaVersion: SUPPORT_CHARGE_VERSION,
    policy,
    includedBaseLineIds: selected,
    excludedBaseLineIds: excluded,
    segments: [] as SupportChargeSegment[],
    appliedMinimum: false,
    appliedMaximum: false,
  }
  const finish = (
    base: CostValue,
    numerator: bigint,
    segments: SupportChargeSegment[],
  ): SupportChargeResult => {
    const minimum =
      policy.minimumAmount === null ? null : units(Decimal.parse(policy.minimumAmount)) * scale
    const maximum =
      policy.maximumAmount === null ? null : units(Decimal.parse(policy.maximumAmount)) * scale
    const appliedMinimum = minimum !== null && numerator < minimum
    const floored = appliedMinimum ? minimum! : numerator
    const appliedMaximum = maximum !== null && floored > maximum
    const bounded = appliedMaximum ? maximum! : floored
    return {
      ...common,
      base,
      segments,
      appliedMinimum,
      appliedMaximum,
      cost: calculatedCost(Money.of(roundExact(bounded), input.currency)),
    }
  }
  if (policy.kind === 'fixed') {
    if (selected.length)
      invalid('baseLineIds', '정액 지원료에는 사용하지 않는 비용 모수를 지정하지 않는다.')
    return finish(
      notApplicableCost('SUPPORT_FIXED_NO_BASE'),
      units(Decimal.parse(policy.amount)) * scale,
      [],
    )
  }
  if (!selected.length) invalid('baseLineIds', '요율 지원료의 적용 대상 비용 행을 명시해야 한다.')
  const missingGraph = graphMissing(root, selected, lines)
  const missingBase = selected.filter((key) => !lines.has(key))
  let total = Decimal.ZERO
  let known = false
  let applicable = false
  const missingFields = new Set<string>()
  for (const key of selected) {
    const cost = lines.get(key)?.cost
    if (!cost) continue
    if (cost.status === 'not_applicable') continue
    applicable = true
    if (cost.status === 'unknown') {
      missingFields.add('lines.' + key + '.cost')
      cost.missingFields.forEach((field) => missingFields.add('lines.' + key + '.' + field))
    }
    const value = cost.status === 'calculated' ? cost.value : cost.knownPartial
    if (value) {
      total = total.plus(value.amount)
      known = true
    }
  }
  const missingReason = missingBase.length
    ? 'SUPPORT_BASE_LINE_MISSING'
    : missingGraph.length
      ? 'SUPPORT_DEPENDENCY_MISSING'
      : missingFields.size
        ? 'SUPPORT_BASE_UNCONFIRMED'
        : null
  if (missingReason) {
    missingGraph.forEach((key) => missingFields.add('lines.' + key))
    const fields = [...missingFields].sort()
    return {
      ...common,
      base: unknownCost(missingReason, fields, known ? Money.of(total, input.currency) : undefined),
      // volume은 경계에서 요율이 낮아질 수 있어 부분 모수를 지원료 하한으로 표시하지 않습니다.
      cost: unknownCost(missingReason, fields),
    }
  }
  if (!applicable) {
    const base = notApplicableCost('SUPPORT_BASE_NOT_APPLICABLE')
    return { ...common, base, cost: base }
  }
  if (total.isNegative()) invalid('base', '적용 대상 비용 합계는 음수 지원료 모수가 될 수 없다.')
  const base = calculatedCost(Money.of(total, input.currency))
  const segments: SupportChargeSegment[] = []
  let numerator = 0n
  const add = (quantity: Decimal, rate: string) => {
    const exact = units(quantity) * units(Decimal.parse(rate))
    numerator += exact
    segments.push({
      quantity: quantity.toString(),
      rate,
      exactAmount: { numerator: String(exact), denominator: String(exactDenominator) },
    })
  }
  if (policy.kind === 'rate') add(total, policy.rate)
  else if (policy.kind === 'volume') {
    const tier = policy.tiers.find(
      (row) => row.upTo === null || total.compare(Decimal.parse(row.upTo)) <= 0,
    )!
    add(total, tier.rate)
  } else {
    let previous = Decimal.ZERO
    for (const tier of policy.tiers) {
      if (total.compare(previous) <= 0) break
      const end =
        tier.upTo === null || total.compare(Decimal.parse(tier.upTo)) <= 0
          ? total
          : Decimal.parse(tier.upTo)
      add(end.minus(previous), tier.rate)
      previous = end
    }
  }
  return finish(base, numerator, segments)
}
