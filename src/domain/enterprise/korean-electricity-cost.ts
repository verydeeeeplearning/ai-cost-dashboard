import { InvalidInputError } from '@/domain/errors/domain-error'
import { facilityEnergy, type EnergyBoundary } from '@/domain/goodput/energy-boundary'
import {
  calculatedCost,
  notApplicableCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { assertEnterpriseText } from './business-service'
import { assertEnterprisePeriod, parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { decimalRational, multiplyRational, rational, roundRational12 } from './discount-factor'

type DayKind = 'weekday' | 'saturday' | 'sunday' | 'holiday'
type Rounding =
  { readonly mode: 'none' } | { readonly mode: 'floor' | 'half_up'; readonly unit: string }
interface FixedReference {
  readonly id: string
  readonly contentHash: string
}
export interface KoreanElectricityProfile {
  readonly country: 'KR'
  readonly region: string
  readonly contractType: string
  readonly voltage: string
  readonly option: string
}
export interface KoreanElectricityTariff extends FixedReference {
  readonly sourceRef: string
  readonly syntheticDependency: boolean
  readonly profile: KoreanElectricityProfile
  readonly effectivePeriod: EnterprisePeriod
  readonly basicKrwPerKw: string | null
  readonly bands: readonly {
    readonly id: string
    readonly season: string
    readonly months: readonly number[]
    readonly days: readonly DayKind[]
    readonly startMinute: number
    readonly endMinute: number
    readonly krwPerKwh: string | null
  }[]
  readonly adjustments:
    | readonly {
        readonly id: string
        readonly krwPerKwh: string | null
        readonly includedInEnergyRate: boolean
      }[]
    | null
  readonly unsupportedRules: readonly string[]
}
export interface KoreanElectricityInput {
  readonly period: EnterprisePeriod
  readonly powerInSupplierPrice: 'included' | 'excluded' | 'unknown'
  readonly supply: 'kepco_reference' | 'colocation_contract'
  readonly syntheticDependency: boolean
  readonly profile:
    | (KoreanElectricityProfile & { readonly applicability: 'confirmed' | 'assumed' | 'unknown' })
    | null
  readonly calendar:
    | (FixedReference & { readonly period: EnterprisePeriod; readonly holidays: readonly string[] })
    | null
  readonly tariffs: readonly KoreanElectricityTariff[]
  readonly energy: readonly {
    readonly id: string
    readonly period: EnterprisePeriod
    readonly sourceRef: string
    readonly boundary: EnergyBoundary
    readonly pue: string | null
    readonly reading:
      | {
          readonly kind: 'average_kw'
          readonly value: string | null
          readonly basis: 'measured_average' | 'load_curve_estimate'
        }
      | {
          readonly kind: 'kwh'
          readonly value: string | null
          readonly basis: 'metered' | 'estimated'
        }
    readonly distribution: 'uniform_assumption' | 'unknown'
  }[]
  readonly basicCharges: readonly {
    readonly id: string
    readonly period: EnterprisePeriod
    readonly tariffId: string
    readonly billingDemandKw: string | null
    readonly contractPowerKw: string | null
    readonly billedMonths: string
    readonly allocationShare: string | null
    readonly sourceRef: string
  }[]
  readonly invoicePolicy:
    | (FixedReference & {
        readonly effectivePeriod: EnterprisePeriod
        readonly taxes: readonly {
          readonly id: string
          readonly rate: string
          readonly basis: readonly ('basic' | 'energy' | 'adjustments')[]
          readonly rounding: Rounding
        }[]
        readonly rounding: Rounding
      })
    | null
}
export interface KoreanElectricitySegment {
  readonly readingId: string
  readonly period: EnterprisePeriod
  readonly sourceRef: string
  readonly tariffId: string | null
  readonly tariffHash: string | null
  readonly calendarId: string | null
  readonly bandId: string | null
  readonly season: string | null
  readonly dayKind: DayKind
  readonly facilityKwh: string | null
  readonly krwPerKwh: string | null
  readonly energy: CostValue
  readonly adjustments: CostValue
}
export interface KoreanElectricityResult {
  readonly engineVersion: 'korean-electricity/1'
  readonly period: EnterprisePeriod
  readonly profile: KoreanElectricityInput['profile']
  readonly energy: CostValue
  readonly adjustments: CostValue
  readonly basic: CostValue
  readonly allocatedBasic: CostValue
  readonly taxes: CostValue
  readonly total: CostValue
  readonly segments: readonly KoreanElectricitySegment[]
  readonly readings: readonly {
    readonly readingId: string
    readonly facilityKwh: string | null
    readonly distribution: 'uniform_assumption' | 'unknown' | 'not_required'
    readonly energy: CostValue
    readonly adjustments: CostValue
  }[]
  readonly energyRange: {
    readonly low: CostValue
    readonly high: CostValue
    readonly scope: 'energy_only'
  } | null
  readonly syntheticDependency: boolean
  readonly warnings: readonly string[]
  readonly realizedSavings: false
  readonly invoiceConfirmed: false
}
const HOUR = 3600000,
  DAY = 86400000
const format = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
function invalid(field: string): never {
  throw new InvalidInputError(
    field,
    '국내 전기요금의 기간·프로필·단위·고정 근거를 확인해야 합니다.',
  )
}
function num(value: string, field: string, allowNegative = false): Decimal {
  const result = parseEnterpriseDecimal(value, field)
  if (!allowNegative && result.isNegative()) invalid(field)
  return result
}
const money = (value: Decimal) => calculatedCost(Money.of(value, 'KRW'))
const missing = (reason: string, field = reason) => unknownCost(reason, [field])
function period(value: EnterprisePeriod) {
  assertEnterprisePeriod(value)
  if (
    value.timeZone !== 'Asia/Seoul' ||
    Date.parse(value.end) - Date.parse(value.start) > 3660 * DAY
  )
    invalid('period')
}
function ref(value: FixedReference) {
  assertEnterpriseText(value.id, 'revisionId', 200)
  if (/^(latest|current|head)$/i.test(value.id.trim()) || !/^[a-f0-9]{64}$/.test(value.contentHash))
    invalid('fixedReference')
}
function profile(value: KoreanElectricityProfile) {
  if (value.country !== 'KR') invalid('country')
  for (const key of ['region', 'contractType', 'voltage', 'option'] as const)
    assertEnterpriseText(value[key], key, 100)
}
const sameProfile = (a: KoreanElectricityProfile, b: KoreanElectricityProfile) =>
  (['country', 'region', 'contractType', 'voltage', 'option'] as const).every(
    (key) => a[key] === b[key],
  )
const contains = (a: EnterprisePeriod, b: EnterprisePeriod) =>
  Date.parse(a.start) <= Date.parse(b.start) && Date.parse(b.end) <= Date.parse(a.end)
function unique(values: readonly string[], field: string) {
  if (new Set(values).size !== values.length) invalid(field)
  values.forEach((value) => assertEnterpriseText(value, field, 200))
}
function rounding(value: Rounding) {
  if (value.mode === 'none') return
  if (!['floor', 'half_up'].includes(value.mode) || !num(value.unit, 'rounding.unit').isPositive())
    invalid('rounding')
}
function round(value: Decimal, policy: Rounding): Decimal {
  if (policy.mode === 'none') return value
  const amount = decimalRational(value),
    unit = decimalRational(policy.unit)
  const numerator = amount.numerator * unit.denominator,
    denominator = amount.denominator * unit.numerator
  let count = numerator / denominator
  const remainder = numerator % denominator
  if (policy.mode === 'floor' && remainder < 0n) count--
  if (policy.mode === 'half_up' && (remainder < 0n ? -remainder : remainder) * 2n >= denominator)
    count += numerator < 0n ? -1n : 1n
  return roundRational12(multiplyRational(rational(count), unit))
}
function multiply(value: Decimal, rate: string): CostValue {
  const factor = num(rate, 'rate', true),
    result = value.times(factor)
  return !value.isZero() && !factor.isZero() && result.isZero()
    ? missing('ELECTRICITY_PRECISION_UNSUPPORTED')
    : money(result)
}
function validate(input: KoreanElectricityInput): void {
  if (input.tariffs.length > 64 || input.energy.length > 10000 || input.basicCharges.length > 1200)
    invalid('supportLimit')
  if (input.profile) {
    profile(input.profile)
    if (!['confirmed', 'assumed', 'unknown'].includes(input.profile.applicability))
      invalid('applicability')
  }
  if (input.calendar) {
    ref(input.calendar)
    period(input.calendar.period)
    unique(input.calendar.holidays, 'holidays')
    if (input.calendar.holidays.some((value) => !isCatalogDate(value))) invalid('holidays')
  }
  unique(
    input.tariffs.map((v) => v.id),
    'tariffId',
  )
  for (const tariff of input.tariffs) {
    ref(tariff)
    profile(tariff.profile)
    period(tariff.effectivePeriod)
    assertEnterpriseText(tariff.sourceRef, 'sourceRef', 1000)
    if (typeof tariff.syntheticDependency !== 'boolean' || tariff.bands.length > 1000)
      invalid('tariff')
    if (tariff.basicKrwPerKw !== null) num(tariff.basicKrwPerKw, 'basicKrwPerKw')
    unique(
      tariff.bands.map((v) => v.id),
      'bandId',
    )
    unique(tariff.unsupportedRules, 'unsupportedRules')
    for (const band of tariff.bands) {
      assertEnterpriseText(band.season, 'season', 100)
      if (
        !band.months.length ||
        !band.days.length ||
        new Set(band.months).size !== band.months.length ||
        new Set(band.days).size !== band.days.length ||
        band.months.some((m) => !Number.isInteger(m) || m < 1 || m > 12) ||
        band.days.some((d) => !['weekday', 'saturday', 'sunday', 'holiday'].includes(d)) ||
        !Number.isInteger(band.startMinute) ||
        !Number.isInteger(band.endMinute) ||
        band.startMinute < 0 ||
        band.endMinute > 1440 ||
        band.startMinute >= band.endMinute
      )
        invalid('band')
      if (band.krwPerKwh !== null) num(band.krwPerKwh, 'krwPerKwh')
    }
    if (tariff.adjustments !== null) {
      unique(
        tariff.adjustments.map((v) => v.id),
        'adjustmentId',
      )
      for (const item of tariff.adjustments) {
        if (typeof item.includedInEnergyRate !== 'boolean') invalid('includedInEnergyRate')
        if (item.krwPerKwh !== null) num(item.krwPerKwh, 'adjustmentRate', true)
      }
    }
  }
  for (const rows of [input.energy, input.basicCharges]) {
    unique(
      rows.map((v) => v.id),
      'intervalId',
    )
    const ordered = rows.toSorted((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))
    for (const [index, item] of ordered.entries()) {
      period(item.period)
      assertEnterpriseText(item.sourceRef, 'sourceRef', 1000)
      if (
        !contains(input.period, item.period) ||
        (index > 0 && Date.parse(ordered[index - 1]!.period.end) > Date.parse(item.period.start))
      )
        invalid('overlappingIntervals')
    }
  }
  for (const item of input.energy) {
    if (
      !['it', 'gpu', 'facility'].includes(item.boundary) ||
      !['uniform_assumption', 'unknown'].includes(item.distribution)
    )
      invalid('energyBoundary')
    if (item.pue !== null && num(item.pue, 'pue').compare(Decimal.ONE) < 0) invalid('pue')
    if (item.boundary === 'facility' && item.pue !== null) invalid('pueAlreadyIncluded')
    if (item.reading.value !== null) num(item.reading.value, 'reading')
    if (
      item.reading.kind === 'average_kw'
        ? !['measured_average', 'load_curve_estimate'].includes(item.reading.basis)
        : item.reading.kind !== 'kwh' || !['metered', 'estimated'].includes(item.reading.basis)
    )
      invalid('readingBasis')
  }
  for (const item of input.basicCharges) {
    assertEnterpriseText(item.tariffId, 'tariffId', 200)
    if (item.billingDemandKw !== null) num(item.billingDemandKw, 'billingDemandKw')
    if (item.contractPowerKw !== null) num(item.contractPowerKw, 'contractPowerKw')
    if (!num(item.billedMonths, 'billedMonths').isPositive()) invalid('billedMonths')
    if (
      item.allocationShare !== null &&
      num(item.allocationShare, 'allocationShare').compare(Decimal.ONE) > 0
    )
      invalid('allocationShare')
  }
  const policy = input.invoicePolicy
  if (policy) {
    ref(policy)
    period(policy.effectivePeriod)
    rounding(policy.rounding)
    unique(
      policy.taxes.map((v) => v.id),
      'taxId',
    )
    if (policy.taxes.length > 16) invalid('taxLimit')
    for (const tax of policy.taxes) {
      if (
        num(tax.rate, 'taxRate').compare(Decimal.ONE) > 0 ||
        !tax.basis.length ||
        new Set(tax.basis).size !== tax.basis.length ||
        tax.basis.some((v) => !['basic', 'energy', 'adjustments'].includes(v))
      )
        invalid('taxBasis')
      rounding(tax.rounding)
    }
  }
}
function local(at: number, holidays: ReadonlySet<string>) {
  const parts = format.formatToParts(at),
    part = (key: string) => parts.find((p) => p.type === key)!.value
  const date = `${part('year')}-${part('month')}-${part('day')}`,
    midnight = Date.parse(`${date}T00:00:00+09:00`)
  const minute = Number(part('hour')) * 60 + Number(part('minute'))
  // 이 계산 버전의 시간대는 UTC+9인 서울입니다. 다른 오프셋을 조용히 적용하지 않습니다.
  if (Math.floor((at - midnight) / 60000) !== minute) invalid('unsupportedSeoulOffset')
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  const dayKind: DayKind = holidays.has(date)
    ? 'holiday'
    : weekday === 0
      ? 'sunday'
      : weekday === 6
        ? 'saturday'
        : 'weekday'
  return { date, midnight, minute, month: Number(part('month')), dayKind }
}
interface Slice {
  start: number
  end: number
  tariff: KoreanElectricityTariff | null
  band: KoreanElectricityTariff['bands'][number] | null
  dayKind: DayKind
  reason: string | null
}
function split(input: KoreanElectricityInput, value: EnterprisePeriod): Slice[] {
  const rows: Slice[] = [],
    end = Date.parse(value.end),
    holidays = new Set(input.calendar?.holidays ?? [])
  let at = Date.parse(value.start)
  while (at < end) {
    if (rows.length >= 100000) invalid('segmentLimit')
    const day = local(at, holidays),
      active = input.tariffs.filter(
        (t) =>
          sameProfile(t.profile, input.profile!) &&
          Date.parse(t.effectivePeriod.start) <= at &&
          at < Date.parse(t.effectivePeriod.end),
      )
    const tariff = active.length === 1 ? active[0]! : null
    const matches =
      tariff?.bands.filter(
        (b) =>
          b.months.includes(day.month) &&
          b.days.includes(day.dayKind) &&
          b.startMinute <= day.minute &&
          day.minute < b.endMinute,
      ) ?? []
    const band = matches.length === 1 ? matches[0]! : null
    const boundaries = [
      end,
      day.midnight + DAY,
      ...input.tariffs.flatMap((t) => [
        Date.parse(t.effectivePeriod.start),
        Date.parse(t.effectivePeriod.end),
        ...t.bands
          .filter((b) => b.months.includes(day.month) && b.days.includes(day.dayKind))
          .flatMap((b) => [
            day.midnight + b.startMinute * 60000,
            day.midnight + b.endMinute * 60000,
          ]),
      ]),
      ...(input.calendar
        ? [Date.parse(input.calendar.period.start), Date.parse(input.calendar.period.end)]
        : []),
    ]
    const next = Math.min(...boundaries.filter((point) => point > at))
    const reason =
      !input.calendar ||
      Date.parse(input.calendar.period.start) > at ||
      next > Date.parse(input.calendar.period.end)
        ? 'CALENDAR_UNCONFIRMED'
        : active.length === 0
          ? 'TARIFF_MISSING'
          : active.length > 1
            ? 'TARIFF_AMBIGUOUS'
            : matches.length === 0
              ? 'TIME_BAND_MISSING'
              : matches.length > 1
                ? 'TIME_BAND_AMBIGUOUS'
                : band?.krwPerKwh === null
                  ? 'ENERGY_RATE_UNCONFIRMED'
                  : null
    rows.push({ start: at, end: next, tariff, band, dayKind: day.dayKind, reason })
    at = next
  }
  return rows
}
function covers(
  rows: readonly { readonly period: EnterprisePeriod }[],
  target: EnterprisePeriod,
): boolean {
  const ordered = rows.toSorted((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))
  let at = Date.parse(target.start)
  for (const row of ordered) {
    if (Date.parse(row.period.start) !== at) return false
    at = Date.parse(row.period.end)
  }
  return at === Date.parse(target.end)
}
function energyOf(item: KoreanElectricityInput['energy'][number]) {
  const value = item.reading.value === null ? null : num(item.reading.value, 'energy')
  const kwh =
    value === null
      ? null
      : item.reading.kind === 'kwh'
        ? value
        : roundRational12(
            multiplyRational(
              decimalRational(value),
              rational(
                BigInt(Date.parse(item.period.end) - Date.parse(item.period.start)),
                BigInt(HOUR),
              ),
            ),
          )
  if (value?.isPositive() && kwh?.isZero())
    return { status: 'unknown' as const, reasonCode: 'ELECTRICITY_PRECISION_UNSUPPORTED' }
  return facilityEnergy(
    kwh === null
      ? { status: 'unknown', reasonCode: 'ENERGY_UNCONFIRMED' }
      : {
          status: 'calculated',
          kwh,
          boundary: item.boundary,
          validation: 'unconfirmed',
          interpretation: 'unverified_reference',
        },
    item.pue,
  )
}
function adjustment(tariff: KoreanElectricityTariff | null, kwh: Decimal | null): CostValue {
  if (!tariff || tariff.adjustments === null) return missing('ADJUSTMENTS_UNCONFIRMED')
  if (!tariff.adjustments.length) return money(Decimal.ZERO)
  return sumCosts(
    tariff.adjustments.map((item) =>
      item.includedInEnergyRate
        ? notApplicableCost('ALREADY_INCLUDED')
        : kwh === null
          ? missing('ENERGY_DISTRIBUTION_UNCONFIRMED')
          : item.krwPerKwh === null
            ? missing('ADJUSTMENT_RATE_UNCONFIRMED', item.id)
            : multiply(kwh, item.krwPerKwh),
    ),
  )
}
function base(input: KoreanElectricityInput) {
  const billed: CostValue[] = [],
    allocated: CostValue[] = []
  for (const item of input.basicCharges) {
    const tariff = input.tariffs.find((t) => t.id === item.tariffId)
    const cost =
      !tariff ||
      !sameProfile(tariff.profile, input.profile!) ||
      !contains(tariff.effectivePeriod, item.period)
        ? missing('BASIC_TARIFF_UNCONFIRMED')
        : item.billingDemandKw === null
          ? missing('BILLING_DEMAND_UNCONFIRMED', 'billingDemandKw')
          : tariff.basicKrwPerKw === null
            ? missing('BASIC_RATE_UNCONFIRMED')
            : multiply(
                num(item.billingDemandKw, 'billingDemandKw').times(
                  num(item.billedMonths, 'billedMonths'),
                ),
                tariff.basicKrwPerKw,
              )
    billed.push(cost)
    allocated.push(
      item.allocationShare === null
        ? missing('ALLOCATION_SHARE_UNCONFIRMED')
        : cost.status === 'calculated'
          ? multiply(cost.value.amount, item.allocationShare)
          : cost,
    )
  }
  if (!covers(input.basicCharges, input.period)) {
    billed.push(missing('BASIC_COVERAGE_UNCONFIRMED'))
    allocated.push(missing('BASIC_COVERAGE_UNCONFIRMED'))
  }
  return { basic: sumCosts(billed), allocatedBasic: sumCosts(allocated) }
}
/** 1개 청구 기간의 추정입니다. 고정 요금·공휴일·현재 사용권은 호출자가 확인합니다. */
export function calculateKoreanElectricityCost(
  input: KoreanElectricityInput,
): KoreanElectricityResult {
  period(input.period)
  if (
    typeof input.syntheticDependency !== 'boolean' ||
    !['included', 'excluded', 'unknown'].includes(input.powerInSupplierPrice) ||
    !['kepco_reference', 'colocation_contract'].includes(input.supply)
  )
    invalid('context')
  const seed = {
    engineVersion: 'korean-electricity/1' as const,
    period: { ...input.period },
    profile: input.profile ? { ...input.profile } : null,
    syntheticDependency:
      input.syntheticDependency || input.tariffs.some((v) => v.syntheticDependency),
    realizedSavings: false as const,
    invoiceConfirmed: false as const,
  }
  const blocked =
    input.powerInSupplierPrice === 'included'
      ? notApplicableCost('POWER_ALREADY_INCLUDED')
      : input.powerInSupplierPrice === 'unknown'
        ? missing('POWER_INCLUSION_UNCONFIRMED')
        : input.supply === 'colocation_contract'
          ? missing('COLOCATION_CONTRACT_REQUIRED')
          : input.profile === null || input.profile.applicability === 'unknown'
            ? missing('TARIFF_PROFILE_UNCONFIRMED')
            : null
  if (blocked)
    return {
      ...seed,
      energy: blocked,
      adjustments: blocked,
      basic: blocked,
      allocatedBasic: blocked,
      taxes: blocked,
      total: blocked,
      segments: [],
      readings: [],
      energyRange: null,
      warnings: [],
    }
  validate(input)
  const segments: KoreanElectricitySegment[] = [],
    readings: Array<KoreanElectricityResult['readings'][number]> = [],
    rangeLow: CostValue[] = [],
    rangeHigh: CostValue[] = [],
    warnings = new Set<string>(['BILL_ESTIMATE_NOT_INVOICE'])
  let hasRange = false
  if (input.profile!.applicability === 'assumed') warnings.add('TARIFF_PROFILE_ASSUMED')
  for (const item of input.energy) {
    const slices = split(input, item.period),
      energy = energyOf(item)
    const distributionUnknown = item.distribution === 'unknown' && slices.length > 1
    if (item.distribution === 'uniform_assumption') warnings.add('UNIFORM_LOAD_ASSUMPTION')
    if (item.reading.basis === 'load_curve_estimate' || item.reading.basis === 'estimated')
      warnings.add('ENERGY_ESTIMATED')
    let assigned = Decimal.ZERO
    const costs: CostValue[] = [],
      adjustmentCosts: CostValue[] = []
    for (const [index, slice] of slices.entries()) {
      const kwh =
        energy.status !== 'calculated' || distributionUnknown
          ? null
          : index === slices.length - 1
            ? energy.kwh.minus(assigned)
            : roundRational12(
                multiplyRational(
                  decimalRational(energy.kwh),
                  rational(
                    BigInt(slice.end - slice.start),
                    BigInt(Date.parse(item.period.end) - Date.parse(item.period.start)),
                  ),
                ),
              )
      if (kwh?.isNegative()) invalid('energyAllocationPrecision')
      if (kwh) assigned = assigned.plus(kwh)
      const reason =
        energy.status === 'unknown'
          ? energy.reasonCode
          : (slice.reason ?? (distributionUnknown ? 'ENERGY_DISTRIBUTION_UNCONFIRMED' : null))
      const cost = reason ? missing(reason) : multiply(kwh!, slice.band!.krwPerKwh!)
      const additional = reason ? missing(reason) : adjustment(slice.tariff, kwh)
      costs.push(cost)
      adjustmentCosts.push(additional)
      segments.push({
        readingId: item.id,
        period: {
          start: new Date(slice.start).toISOString(),
          end: new Date(slice.end).toISOString(),
          timeZone: 'Asia/Seoul',
        },
        sourceRef: item.sourceRef,
        tariffId: slice.tariff?.id ?? null,
        tariffHash: slice.tariff?.contentHash ?? null,
        calendarId: input.calendar?.id ?? null,
        bandId: slice.band?.id ?? null,
        season: slice.band?.season ?? null,
        dayKind: slice.dayKind,
        facilityKwh: kwh?.toString() ?? null,
        krwPerKwh: slice.band?.krwPerKwh ?? null,
        energy: cost,
        adjustments: additional,
      })
    }
    const flat =
      distributionUnknown &&
      energy.status === 'calculated' &&
      slices.every(
        (v) =>
          v.reason === null &&
          num(v.band!.krwPerKwh!, 'rate').equals(num(slices[0]!.band!.krwPerKwh!, 'rate')),
      )
    const sameAdjustments = slices.every(
      (v) =>
        JSON.stringify(v.tariff?.adjustments) === JSON.stringify(slices[0]!.tariff?.adjustments),
    )
    readings.push({
      readingId: item.id,
      facilityKwh: energy.status === 'calculated' ? energy.kwh.toString() : null,
      distribution: flat || slices.length === 1 ? 'not_required' : item.distribution,
      energy:
        flat && energy.status === 'calculated'
          ? multiply(energy.kwh, slices[0]!.band!.krwPerKwh!)
          : sumCosts(costs),
      adjustments:
        flat && sameAdjustments && energy.status === 'calculated'
          ? adjustment(slices[0]!.tariff, energy.kwh)
          : sumCosts(adjustmentCosts),
    })
    if (distributionUnknown) {
      if (!flat) hasRange = true
      if (energy.status === 'calculated' && slices.every((v) => v.reason === null)) {
        const rates = slices
          .map((v) => num(v.band!.krwPerKwh!, 'rate'))
          .toSorted((a, b) => a.compare(b))
        rangeLow.push(multiply(energy.kwh, rates[0]!.toString()))
        rangeHigh.push(multiply(energy.kwh, rates.at(-1)!.toString()))
      } else {
        rangeLow.push(missing('ENERGY_RANGE_UNCONFIRMED'))
        rangeHigh.push(missing('ENERGY_RANGE_UNCONFIRMED'))
      }
    } else {
      rangeLow.push(sumCosts(costs))
      rangeHigh.push(sumCosts(costs))
    }
  }
  const energyCosts = readings.map((v) => v.energy),
    adjustments = readings.map((v) => v.adjustments)
  if (!covers(input.energy, input.period)) {
    const gap = missing('ENERGY_COVERAGE_UNCONFIRMED')
    energyCosts.push(gap)
    adjustments.push(gap)
    rangeLow.push(gap)
    rangeHigh.push(gap)
  }
  const components = {
    ...base(input),
    energy: sumCosts(energyCosts),
    adjustments: sumCosts(adjustments),
  }
  const policy = input.invoicePolicy
  const taxes =
    !policy || !contains(policy.effectivePeriod, input.period)
      ? missing('INVOICE_POLICY_UNCONFIRMED')
      : policy.taxes.length === 0
        ? money(Decimal.ZERO)
        : sumCosts(
            policy.taxes.map((tax) => {
              const taxable = sumCosts(tax.basis.map((key) => components[key]))
              if (num(tax.rate, 'taxRate').isZero()) return money(Decimal.ZERO)
              if (taxable.status === 'unknown') return missing('TAX_BASE_UNCONFIRMED', tax.id)
              if (taxable.status === 'not_applicable') return money(Decimal.ZERO)
              return money(
                round(taxable.value.amount.times(num(tax.rate, 'taxRate')), tax.rounding),
              )
            }),
          )
  let total = sumCosts([components.basic, components.energy, components.adjustments, taxes])
  if (policy && total.status === 'calculated')
    total = money(round(total.value.amount, policy.rounding))
  if (
    input.tariffs.some(
      (v) => segments.some((s) => s.tariffId === v.id) && v.unsupportedRules.length,
    )
  )
    total = unknownCost(
      'TARIFF_RULES_UNCONFIRMED',
      input.tariffs.flatMap((v) => v.unsupportedRules),
    )
  return {
    ...seed,
    ...components,
    taxes,
    total,
    segments,
    readings,
    energyRange: hasRange
      ? { low: sumCosts(rangeLow), high: sumCosts(rangeHigh), scope: 'energy_only' }
      : null,
    warnings: [...warnings],
  }
}
export function compareKoreanElectricityBasicCosts(
  before: KoreanElectricityResult,
  after: KoreanElectricityResult,
) {
  if (
    Date.parse(before.period.start) !== Date.parse(after.period.start) ||
    Date.parse(before.period.end) !== Date.parse(after.period.end) ||
    before.period.timeZone !== after.period.timeZone ||
    !before.profile ||
    !after.profile ||
    !sameProfile(before.profile, after.profile)
  )
    invalid('comparisonPeriod')
  const subtract = (a: CostValue, b: CostValue) =>
    a.status === 'calculated' && b.status === 'calculated'
      ? calculatedCost(a.value.minus(b.value))
      : missing('BASIC_COMPARISON_UNCONFIRMED')
  const billingReductionEstimate = subtract(before.basic, after.basic)
  return {
    allocatedReduction: subtract(before.allocatedBasic, after.allocatedBasic),
    billingReductionEstimate,
    avoidableCash:
      billingReductionEstimate.status === 'calculated' &&
      billingReductionEstimate.value.amount.isZero()
        ? money(Decimal.ZERO)
        : missing('CONTRACT_CASH_EFFECT_UNCONFIRMED'),
    realizedSavings: false as const,
  }
}
