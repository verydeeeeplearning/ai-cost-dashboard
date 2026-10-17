import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import { assertEnterprisePeriod, parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { assertEnterpriseText } from './business-service'
import { sameEnterprisePeriod } from './alternative'
import {
  addRational,
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
  type Rational,
} from './discount-factor'

type TimeBasis = 'paid' | 'worked' | 'productive'
interface FixedReference {
  readonly id: string
  readonly contentHash: string
  readonly sourceRef: string
}
interface Population {
  readonly occupation: string
  readonly industry: string
  readonly companySize: string
  readonly region: string
}
type RangeValues = {
  readonly low: string | null
  readonly base: string | null
  readonly high: string | null
}
export interface LaborCostReference extends FixedReference {
  readonly sourcePeriod: EnterprisePeriod
  readonly currency: string
  readonly population: Population
  readonly unit: 'month' | 'hour'
  readonly timeBasis: TimeBasis
  readonly payComponents: readonly string[]
  readonly employerBurden: 'included' | 'excluded' | 'unknown'
  readonly syntheticDependency: boolean
  readonly values: RangeValues
  readonly rangeBasis: {
    readonly kind: 'published_interval' | 'scenario'
    readonly sourceRef: string
    readonly policyRevisionId: string
  } | null
  readonly monthlyHours: {
    readonly value: string | null
    readonly timeBasis: TimeBasis
    readonly sourcePeriod: EnterprisePeriod
    readonly sourceRef: string
  } | null
}
export interface LaborCostInput {
  readonly roleId: string
  readonly period: EnterprisePeriod
  readonly minutes: string | null
  readonly timeBasis: TimeBasis
  readonly population: Population
  readonly syntheticDependency: boolean
  readonly reference: LaborCostReference
  readonly selectionPolicy: FixedReference & { readonly reason: string }
  readonly burdenPolicy: (FixedReference & { readonly rate: string | null }) | null
  readonly timeConversion:
    | (FixedReference & {
        readonly from: TimeBasis
        readonly to: TimeBasis
        readonly targetShareOfSource: string
      })
    | null
}
function invalid(field: string): never {
  throw new InvalidInputError(
    field,
    '임금 통계의 모집단·기간·시간 분모·부담 범위를 확인해야 합니다.',
  )
}
function nonnegative(value: string, field: string) {
  const d = parseEnterpriseDecimal(value, field)
  if (d.isNegative()) invalid(field)
  return d
}
function fixed(value: FixedReference) {
  assertEnterpriseText(value.id, 'referenceId', 200)
  assertEnterpriseText(value.sourceRef, 'sourceRef', 1000)
  if (/^(latest|current|head)$/i.test(value.id.trim()) || !/^[a-f0-9]{64}$/.test(value.contentHash))
    invalid('reference')
}
function population(value: Population) {
  for (const key of ['occupation', 'industry', 'companySize', 'region'] as const)
    assertEnterpriseText(value[key], key, 200)
}
const timeBasis = (value: TimeBasis) => {
  if (!['paid', 'worked', 'productive'].includes(value)) invalid('timeBasis')
}
function validate(input: LaborCostInput) {
  const ref = input.reference
  fixed(ref)
  fixed(input.selectionPolicy)
  assertEnterpriseText(input.selectionPolicy.reason, 'selectionReason', 1000)
  assertEnterpriseText(input.roleId, 'roleId', 200)
  assertEnterprisePeriod(input.period)
  assertEnterprisePeriod(ref.sourcePeriod)
  population(input.population)
  population(ref.population)
  timeBasis(input.timeBasis)
  timeBasis(ref.timeBasis)
  if (
    !isCurrencyCode(ref.currency) ||
    !['month', 'hour'].includes(ref.unit) ||
    !['included', 'excluded', 'unknown'].includes(ref.employerBurden) ||
    typeof input.syntheticDependency !== 'boolean' ||
    typeof ref.syntheticDependency !== 'boolean'
  )
    invalid('reference')
  if (input.minutes !== null) nonnegative(input.minutes, 'minutes')
  if (!ref.payComponents.length || new Set(ref.payComponents).size !== ref.payComponents.length)
    invalid('payComponents')
  ref.payComponents.forEach((value) => assertEnterpriseText(value, 'payComponent', 200))
  for (const key of ['low', 'base', 'high'] as const)
    if (ref.values[key] !== null) nonnegative(ref.values[key], key)
  if (
    (ref.values.low === null) !== (ref.values.high === null) ||
    (ref.values.low !== null && ref.rangeBasis === null)
  )
    invalid('rangeBasis')
  if (ref.rangeBasis) {
    if (!['published_interval', 'scenario'].includes(ref.rangeBasis.kind)) invalid('rangeBasis')
    assertEnterpriseText(ref.rangeBasis.sourceRef, 'rangeSource', 1000)
    assertEnterpriseText(ref.rangeBasis.policyRevisionId, 'rangePolicy', 200)
  }
  const ordered = [ref.values.low, ref.values.base, ref.values.high]
    .filter((v): v is string => v !== null)
    .map((v) => nonnegative(v, 'wage'))
  if (ordered.some((v, index) => index > 0 && v.compare(ordered[index - 1]!) < 0))
    invalid('rangeOrder')
  if (ref.unit === 'hour' && ref.monthlyHours !== null) invalid('hourlyReferenceDenominator')
  if (ref.monthlyHours) {
    const hours = ref.monthlyHours
    timeBasis(hours.timeBasis)
    assertEnterprisePeriod(hours.sourcePeriod)
    assertEnterpriseText(hours.sourceRef, 'hoursSource', 1000)
    if (hours.value !== null) nonnegative(hours.value, 'monthlyHours')
  }
  if (input.burdenPolicy) {
    fixed(input.burdenPolicy)
    if (
      input.burdenPolicy.rate !== null &&
      nonnegative(input.burdenPolicy.rate, 'burdenRate').compare(Decimal.ONE) > 0
    )
      invalid('burdenRate')
  }
  if (input.timeConversion) {
    const conversion = input.timeConversion
    fixed(conversion)
    timeBasis(conversion.from)
    timeBasis(conversion.to)
    const share = nonnegative(conversion.targetShareOfSource, 'targetShareOfSource')
    const bases = ['paid', 'worked', 'productive']
    if (
      !share.isPositive() ||
      share.compare(Decimal.ONE) > 0 ||
      bases.indexOf(conversion.to) <= bases.indexOf(conversion.from)
    )
      invalid('timeConversion')
  }
}
/** 공개 통계는 급여 실측이 아닙니다. 시간 원가의 표시값을 재사용하지 않고 최종 원가까지 유리수로 계산합니다. */
export function calculateLaborCostReference(input: LaborCostInput) {
  validate(input)
  const ref = input.reference,
    missing = (reason: string, partial?: Money) => unknownCost(reason, [reason], partial)
  const warnings = ['PUBLIC_WAGE_ESTIMATE_NOT_PAYROLL', 'REFERENCE_PERIOD_ASSUMPTION']
  const differences = (['occupation', 'industry', 'companySize', 'region'] as const).filter(
    (key) => input.population[key] !== ref.population[key],
  )
  let reason: string | null = differences.length ? 'LABOR_POPULATION_MISMATCH' : null
  let denominator = Decimal.ONE
  if (ref.unit === 'month') {
    const hours = ref.monthlyHours
    if (!hours || hours.value === null || !nonnegative(hours.value, 'hours').isPositive())
      reason ??= 'LABOR_DENOMINATOR_UNCONFIRMED'
    else if (
      hours.timeBasis !== ref.timeBasis ||
      !sameEnterprisePeriod(hours.sourcePeriod, ref.sourcePeriod)
    )
      reason ??= 'LABOR_DENOMINATOR_SCOPE_MISMATCH'
    else denominator = nonnegative(hours.value, 'hours')
  }
  let timeShare = Decimal.ONE
  if (ref.timeBasis !== input.timeBasis) {
    if (
      !input.timeConversion ||
      input.timeConversion.from !== ref.timeBasis ||
      input.timeConversion.to !== input.timeBasis
    )
      reason ??= 'LABOR_TIME_BASIS_MISMATCH'
    else {
      timeShare = nonnegative(input.timeConversion.targetShareOfSource, 'timeShare')
      warnings.push('TIME_BASIS_ASSUMPTION')
    }
  } else if (input.timeConversion !== null) invalid('redundantTimeConversion')
  const requested = input.burdenPolicy?.rate ?? null
  const applied =
    ref.employerBurden === 'included' ? '0' : ref.employerBurden === 'excluded' ? requested : null
  if (ref.employerBurden === 'included' && requested !== null)
    warnings.push('EMPLOYER_BURDEN_ALREADY_INCLUDED')
  const money = (value: Rational) => Money.of(roundRational12(value), ref.currency)
  const quantities = {
    hourly: rational(1n),
    cost:
      input.minutes === null
        ? null
        : multiplyRational(decimalRational(input.minutes), rational(1n, 60n)),
  }
  const values = (quantity: Rational | null) =>
    Object.fromEntries(
      (['low', 'base', 'high'] as const).map((key): [typeof key, CostValue] => {
        if (reason) return [key, missing(reason)]
        if (quantity === null) return [key, missing('LABOR_MINUTES_UNCONFIRMED')]
        const amount = ref.values[key]
        if (amount === null)
          return [key, missing(key === 'base' ? 'WAGE_UNCONFIRMED' : 'LABOR_RANGE_UNCONFIRMED')]
        const divisor = multiplyRational(decimalRational(denominator), decimalRational(timeShare))
        const gross = multiplyRational(
          multiplyRational(
            decimalRational(amount),
            rational(divisor.denominator, divisor.numerator),
          ),
          quantity,
        )
        if (applied === null) return [key, missing('EMPLOYER_BURDEN_UNCONFIRMED', money(gross))]
        const loaded = multiplyRational(gross, addRational(rational(1n), decimalRational(applied)))
        const value = money(loaded)
        return [
          key,
          loaded.numerator !== 0n && value.amount.isZero()
            ? missing('LABOR_PRECISION_UNSUPPORTED')
            : calculatedCost(value),
        ]
      }),
    ) as Record<keyof RangeValues, CostValue>
  return {
    engineVersion: 'labor-cost-reference/1' as const,
    roleId: input.roleId,
    referenceId: ref.id,
    referenceHash: ref.contentHash,
    referencePeriod: { ...ref.sourcePeriod },
    period: { ...input.period },
    hourly: values(quantities.hourly),
    cost: values(quantities.cost),
    appliedBurdenRate: applied,
    rangeMeaning: ref.rangeBasis?.kind ?? null,
    scopeDifferences: differences,
    warnings,
    syntheticDependency: input.syntheticDependency || ref.syntheticDependency,
    claims: {
      actualSalary: false as const,
      cashSavings: false as const,
      realizedRoi: false as const,
    },
  }
}
