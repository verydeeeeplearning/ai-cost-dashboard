import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
  type Rational,
} from '@/domain/enterprise/discount-factor'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { type CostBoundaryRevision } from './cost-boundary-revision'
import { knownLineAmount, type CostLineRevision } from './cost-line'

const dateFormatters = new Map<string, Intl.DateTimeFormat>()
const DATE_FORMATTER_CACHE_LIMIT = 128
function formatter(zone: string) {
  const existing = dateFormatters.get(zone)
  if (existing !== undefined) return existing
  const created = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  })
  if (dateFormatters.size >= DATE_FORMATTER_CACHE_LIMIT)
    dateFormatters.delete(dateFormatters.keys().next().value!)
  dateFormatters.set(zone, created)
  return created
}

function dateParts(at: string, zone: string) {
  const parts = formatter(zone).formatToParts(new Date(at))
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value)
  if (
    part('hour') !== 0 ||
    part('minute') !== 0 ||
    part('second') !== 0 ||
    new Date(at).getUTCMilliseconds() !== 0
  )
    throw new InvalidInputError(
      'period',
      '달력 원가 배분의 기간 경계는 지정 시간대의 자정이어야 한다.',
    )
  return { year: part('year'), month: part('month'), day: part('day') }
}
function units(
  start: string,
  end: string,
  zone: string,
  policy: 'calendar_days' | 'equal_months',
): bigint {
  const a = dateParts(start, zone),
    b = dateParts(end, zone)
  if (policy === 'equal_months') {
    if (a.day !== 1 || b.day !== 1)
      throw new InvalidInputError('period', '월 균등 배분은 월 시작 경계를 명시해야 한다.')
    return BigInt((b.year - a.year) * 12 + b.month - a.month)
  }
  const day = (value: typeof a) => {
    const date = new Date(0)
    date.setUTCFullYear(value.year, value.month - 1, value.day)
    date.setUTCHours(0, 0, 0, 0)
    return date.getTime()
  }
  return BigInt((day(b) - day(a)) / 86400000)
}
/** 원금·기간·환산을 유리수로 유지하고, 누적 경계에서 소수 12자리로 반올림한다. */
export function grossRecognitionCumulative(
  line: CostLineRevision,
  boundary: CostBoundaryRevision,
): { readonly before: Rational; readonly after: Rational } | null {
  const known = knownLineAmount(line.originalAmount)
  if (known === undefined) return null
  let total = decimalRational(known.amount)
  if (known.currency === boundary.reportingCurrency) {
    if (line.fx !== null)
      throw new InvalidInputError('fx', '동일 통화에는 환산을 다시 적용하지 않는다.')
  } else {
    if (
      line.fx === null ||
      line.fx.revisionId.toLowerCase() !== boundary.fxPolicyRevisionId?.toLowerCase() ||
      line.fx.fromCurrency !== known.currency ||
      line.fx.toCurrency !== boundary.reportingCurrency
    )
      throw new InvalidInputError('fx', '다른 통화에는 같은 경계에 고정한 환산 정책이 필요하다.')
    total = multiplyRational(total, decimalRational(line.fx.rate))
  }
  if (boundary.recognitionBasis === 'nominal_cash') {
    if (line.cashDate === null) return null
    const at = Date.parse(line.cashDate)
    return {
      before: at < Date.parse(boundary.period.start) ? total : rational(0n),
      after: at < Date.parse(boundary.period.end) ? total : rational(0n),
    }
  }
  const origin = Date.parse(line.servicePeriod.start),
    finish = Date.parse(line.servicePeriod.end)
  const position = (at: string) => Math.max(origin, Math.min(finish, Date.parse(at)))
  const start = position(boundary.period.start),
    end = position(boundary.period.end)
  if (line.servicePeriod.timeZone !== boundary.period.timeZone)
    throw new InvalidInputError('timeZone', '원가 배분은 같은 시간대를 사용해야 한다.')
  if (line.recognitionPolicy === 'as_reported') {
    if (start < end && (start !== origin || end !== finish)) return null
    return {
      before: start === finish ? total : rational(0n),
      after: end === finish ? total : rational(0n),
    }
  }
  const policy = line.recognitionPolicy
  const whole = units(
    line.servicePeriod.start,
    line.servicePeriod.end,
    boundary.period.timeZone,
    policy,
  )
  if (whole <= 0n) throw new InvalidInputError('period', '인식할 서비스 기간이 필요하다.')
  const cumulative = (at: number) =>
    multiplyRational(
      total,
      rational(
        units(
          line.servicePeriod.start,
          new Date(at).toISOString(),
          boundary.period.timeZone,
          policy,
        ),
        whole,
      ),
    )
  return { before: cumulative(start), after: cumulative(end) }
}

export function recognizeGrossCostLine(
  line: CostLineRevision,
  boundary: CostBoundaryRevision,
): CostValue {
  if (boundary.recognitionBasis === 'nominal_cash') {
    if (line.cashDate === null) return unknownCost('CASH_DATE_UNCONFIRMED', [line.sourceLineKey])
    if (
      Date.parse(line.cashDate) < Date.parse(boundary.period.start) ||
      Date.parse(line.cashDate) >= Date.parse(boundary.period.end)
    )
      return notApplicableCost('OUTSIDE_CASH_PERIOD')
  } else {
    const start = Math.max(Date.parse(line.servicePeriod.start), Date.parse(boundary.period.start)),
      end = Math.min(Date.parse(line.servicePeriod.end), Date.parse(boundary.period.end))
    if (start >= end) return notApplicableCost('OUTSIDE_SERVICE_PERIOD')
    if (line.servicePeriod.timeZone !== boundary.period.timeZone)
      throw new InvalidInputError('timeZone', '원가 배분은 같은 시간대를 사용해야 한다.')
    if (
      line.recognitionPolicy === 'as_reported' &&
      (start !== Date.parse(line.servicePeriod.start) || end !== Date.parse(line.servicePeriod.end))
    )
      return unknownCost('PARTIAL_PERIOD_POLICY_MISSING', ['recognitionPolicy'])
  }
  const cumulative = grossRecognitionCumulative(line, boundary)
  if (cumulative === null) return line.originalAmount
  const amount = Money.of(
    roundRational12(cumulative.after).minus(roundRational12(cumulative.before)),
    boundary.reportingCurrency,
  )
  return line.originalAmount.status === 'calculated'
    ? calculatedCost(amount)
    : line.originalAmount.status === 'unknown'
      ? unknownCost(line.originalAmount.reasonCode, line.originalAmount.missingFields, amount)
      : line.originalAmount
}

/** 분해 보존을 검증한 뒤 각 행의 포함·세금 정책을 적용한다. */
export function applyCostLinePolicies(
  line: CostLineRevision,
  boundary: CostBoundaryRevision,
  gross: CostValue,
): CostValue {
  if (line.inclusion === 'included_in_other' || line.inclusion === 'excluded')
    return notApplicableCost(line.inclusion === 'excluded' ? 'COST_EXCLUDED' : 'INCLUDED_IN_OTHER')
  if (line.inclusion === 'unresolved')
    return unknownCost('INCLUSION_UNCONFIRMED', [line.sourceLineKey])
  if (line.chargeType === 'tax' && boundary.taxPolicy === 'exclude')
    return notApplicableCost('TAX_EXCLUDED')
  if (line.chargeType === 'tax' && boundary.taxPolicy === 'include_nonrecoverable') {
    if (line.taxRecoverable === null)
      return unknownCost('TAX_RECOVERY_UNCONFIRMED', [line.sourceLineKey])
    if (line.taxRecoverable) return notApplicableCost('RECOVERABLE_TAX_EXCLUDED')
  }
  return gross
}

export function recognizeCostLine(
  line: CostLineRevision,
  boundary: CostBoundaryRevision,
): CostValue {
  // 제외 정책 자체가 확정된 경우 금액·현금일의 미확인은 합산 대상이 아니다.
  const policy = applyCostLinePolicies(line, boundary, line.originalAmount)
  if (policy !== line.originalAmount) return policy
  return recognizeGrossCostLine(line, boundary)
}
