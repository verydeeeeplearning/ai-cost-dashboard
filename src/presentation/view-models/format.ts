import type { CostValueDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type { UnconfirmedDto, ViolationDto } from '@/application/dtos/mix-view'
import {
  COPY,
  COST_STATUS_LABELS,
  FIELD_LABELS,
  QUALITY_TIER_LABELS,
  REASON_LABELS,
} from '@/presentation/copy'

// 표시용 형식이다. 계산 결과의 10진 문자열을 화면 표기로만 바꾸고, 바꾼 값을 다시 계산에 사용하지 않는다.

const LOCALE = 'en-US'

/** 통화별 표기 지역이다. 원화는 '만', '억', '조' 단위로 줄이는 ko-KR 형식으로 표기한다. */
const CURRENCY_LOCALES: Readonly<Record<string, string>> = { KRW: 'ko-KR' }

/**
 * 줄여 표기하지 않는 금액의 상한이다. 원화는 1만 원 미만이면 '₩1.56천' 대신 '₩1,564'처럼 원 단위로 표기한다.
 */
const COMPACT_THRESHOLDS: Readonly<Record<string, number>> = { KRW: 10_000 }

/** 보조 단위가 없는 통화(원)에서 소수점 이하를 표기하는 금액의 상한이다. 요청 1건당 비용처럼 작은 금액에 적용한다. */
const MINOR_UNIT_FREE_FRACTION_LIMIT = 100

/** 전체 금액을 유효숫자로 표기하는 절댓값의 상한이다. 이 값 이상은 유효숫자 3자리로 반올림하면 1이 된다. */
const SIGNIFICANT_DIGITS_LIMIT = 0.9995

function localeOf(currency: string): string {
  return CURRENCY_LOCALES[currency] ?? LOCALE
}

/** 통화의 보조 단위 자릿수다. 예를 들어 달러는 2, 원은 0이다. 확인할 수 없으면 2자리로 본다. */
function minorDigitsOf(currency: string): number {
  const { maximumFractionDigits } = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
  }).resolvedOptions()
  return maximumFractionDigits ?? 2
}

/**
 * 금액을 세 자리 유효숫자로 줄여 표기한다. 예를 들어 22,400달러는 '$22.4K'이고, 1억 2,300만 원은 '₩1.23억'이다.
 */
export function formatMoney(money: MoneyDto): string {
  const threshold = COMPACT_THRESHOLDS[money.currency]
  if (threshold !== undefined && Math.abs(Number(money.amount)) < threshold) {
    return formatMoneyFull(money)
  }
  return new Intl.NumberFormat(localeOf(money.currency), {
    style: 'currency',
    currency: money.currency,
    notation: 'compact',
    maximumSignificantDigits: 3,
  }).format(Number(money.amount))
}

/**
 * 금액을 센트 단위까지 표기한다. 정수 금액은 소수점 이하를 생략한다. 보조 단위가 없는 통화(원)는 원 단위로 표기하고,
 * 100 미만의 금액만 소수 둘째 자리까지 표기한다. 근거 보기, 제목, 보고서에 사용한다.
 * 다만 1 미만의 금액은 유효숫자 2~3자리로 표기한다. 예를 들어 요청 1건당 0.003118달러를 센트에서 반올림하면 '$0.00'이
 * 되어 비용이 없는 것으로 읽히므로, '$0.00312'로 표기한다. 반면 유효숫자 3자리로 반올림하면 1이 되는 금액(절댓값
 * 0.9995 이상)은 '$1.0'이 아니라 1 이상 금액과 같이 '$1.00'으로 표기한다.
 */
export function formatMoneyFull(money: MoneyDto): string {
  const value = Number(money.amount)
  if (value !== 0 && Math.abs(value) < SIGNIFICANT_DIGITS_LIMIT) {
    return new Intl.NumberFormat(localeOf(money.currency), {
      style: 'currency',
      currency: money.currency,
      minimumSignificantDigits: 2,
      maximumSignificantDigits: 3,
    }).format(value)
  }
  const wholeUnits =
    minorDigitsOf(money.currency) === 0 && Math.abs(value) >= MINOR_UNIT_FREE_FRACTION_LIMIT
  const fractionDigits = Number.isInteger(value) || wholeUnits ? 0 : 2
  return new Intl.NumberFormat(localeOf(money.currency), {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value)
}

/** 차이 금액에 증감 부호를 붙인다. 0이면 부호가 없다. */
/** 부호 없이 금액의 크기만 표기한다. 방향은 '절감', '증가', '낮다' 같은 문구로 따로 표시한다. */
export function formatMagnitude(money: MoneyDto): string {
  return formatMoney({ ...money, amount: money.amount.replace(/^-/, '') })
}

/**
 * 기준안 대비 차이의 표시 문구다. 부호 대신 '절감', '증가', '차이 없음'으로 방향을 표시해, 요약 화면과 임원 요약이 같은
 * 값을 같은 문구로 표시한다.
 */
export function savingsText(difference: MoneyDto): string {
  const amount = Number(difference.amount)
  if (amount === 0) return COPY.kpi.noDifference
  const magnitude = formatMagnitude(difference)
  return amount < 0 ? COPY.kpi.saved(magnitude) : COPY.kpi.increased(magnitude)
}

export function formatDelta(money: MoneyDto): string {
  const value = Number(money.amount)
  return value > 0 ? `+${formatMoney(money)}` : formatMoney(money)
}

/** 수를 세 자리 유효숫자로 줄여 표기한다. 예를 들어 52,325,000,000은 '52.3B'다. */
export function compactNumber(value: string | number): string {
  return new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumSignificantDigits: 3 }).format(
    Number(value),
  )
}

/** 응답 속도(사용자당 초당 토큰)를 소수 첫째 자리까지 표기한다. 예를 들어 42.857은 '42.9'다. */
export function formatSpeed(speed: string): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(Number(speed))
}

export function formatTokens(tokens: string): string {
  return COPY.tokens(compactNumber(tokens))
}

export function formatPercent(ratio: string): string {
  return new Intl.NumberFormat(LOCALE, { style: 'percent', maximumSignificantDigits: 3 }).format(
    Number(ratio),
  )
}

export function costStatusLabel(status: string): string {
  return COST_STATUS_LABELS[status] ?? status
}

type NotCalculated = Exclude<CostValueDto, { readonly status: 'calculated' }>

/** 미산정·적용 불가 사유다. 누락 필드가 있으면 필드 이름을 함께 표시한다. */
export function reasonText(cost: NotCalculated): string {
  const reason = REASON_LABELS[cost.reasonCode] ?? cost.reasonCode
  const fields = cost.status === 'unknown' ? cost.missingFields : []
  return fields.length === 0
    ? reason
    : `${reason}: ${fields.map((field) => FIELD_LABELS[field] ?? field).join(', ')}`
}

export function violationText(violation: ViolationDto): string {
  switch (violation.code) {
    case 'TIER_INSUFFICIENT':
      return COPY.violations.tierInsufficient(tierLabel(violation.offered))
    case 'DATA_CONSTRAINT':
      return COPY.violations.dataConstraint
    case 'RESPONSE_SPEED_INSUFFICIENT':
      return COPY.violations.responseSpeed(formatSpeed(violation.offered))
    case 'USAGE_MODE_UNSUPPORTED':
      return COPY.violations.usageMode
    case 'WORKLOAD_CURVE_MISSING':
      return COPY.violations.workloadCurveMissing
    default:
      return violation.code
  }
}

/** 근거가 없어 확인하지 못한 조건의 문구다. */
export function unconfirmedText(condition: UnconfirmedDto): string {
  switch (condition.code) {
    case 'RESPONSE_SPEED_UNCONFIRMED':
      return COPY.matrix.responseSpeedUnconfirmed
    case 'SEAT_USAGE_LIMIT':
      return COPY.matrix.seatUsageLimit
    default:
      return condition.code
  }
}

export function tierLabel(tier: string | null): string {
  return tier === null ? COPY.catalogPage.unclassifiedTier : (QUALITY_TIER_LABELS[tier] ?? tier)
}

/** 최상위 품질 등급이다. 이 등급을 요구하면 같은 등급만 조건을 충족한다. */
const TOP_TIER = 'flagship'

/** 요구 품질 등급 문구다. 최상위 등급은 등급 이름만, 나머지 등급은 '이상'을 붙여 표시한다. */
export function requiredTierText(tier: string): string {
  return tier === TOP_TIER ? tierLabel(tier) : COPY.matrix.tierAtLeast(tierLabel(tier))
}

export function periodRangeLabel(periods: readonly { readonly label: string }[]): string {
  const first = periods[0]?.label ?? ''
  const last = periods.at(-1)?.label ?? ''
  return periods.length > 1 ? COPY.periodRange(first, last) : first
}

/** 누적 표기가 없는 기간 범위다. 예를 들어 '1년차~3년차'다. */
export function periodSpanLabel(periods: readonly { readonly label: string }[]): string {
  const first = periods[0]?.label ?? ''
  const last = periods.at(-1)?.label ?? ''
  return periods.length > 1 ? COPY.periodSpan(first, last) : first
}

/** 비율의 증감 문구다. 예를 들어 '11.2% 낮음'이다. 비율이 없으면 사유를 표시한다. */
export function directionText(ratio: RatioDto): string {
  if (ratio.status !== 'calculated') {
    return REASON_LABELS[ratio.reasonCode] ?? ratio.reasonCode
  }
  return ratio.value.startsWith('-')
    ? COPY.kpi.lower(formatPercent(ratio.value.slice(1)))
    : COPY.kpi.higher(formatPercent(ratio.value))
}

/** 기준안 대비 증감률 문구다. 증감률이 없으면 사유를 표시한다. */
export function changeRateText(ratio: RatioDto): string {
  if (ratio.status !== 'calculated') {
    return REASON_LABELS[ratio.reasonCode] ?? ratio.reasonCode
  }
  if (Number(ratio.value) === 0) {
    return COPY.changeRate.same
  }
  return ratio.value.startsWith('-')
    ? COPY.changeRate.lower(formatPercent(ratio.value.slice(1)))
    : COPY.changeRate.higher(formatPercent(ratio.value))
}

/** 10진 문자열의 정수 부분에 자릿수 구분 기호를 넣는다. 소수 부분은 그대로 둔다. */
export function groupDigits(text: string): string {
  const [integer = '', fraction] = text.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction === undefined ? grouped : `${grouped}.${fraction}`
}

/** ISO 8601 시각을 사용자 시간대의 'YYYY-MM-DD HH:mm'으로 표기한다. 해석할 수 없는 시각은 받은 문자열을 그대로 반환한다. */
export function formatLocalDateTime(iso: string): string {
  const time = new Date(iso)
  if (Number.isNaN(time.getTime())) {
    return iso
  }
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`
  return `${date} ${pad(time.getHours())}:${pad(time.getMinutes())}`
}
