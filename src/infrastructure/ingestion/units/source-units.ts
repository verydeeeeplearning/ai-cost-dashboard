import type { CandidateIssue } from '@/application/platform/ports/ingestion'

/** JSON 숫자와 10진 문자열의 표기다. 지수 표기(예: 3.7e-06)를 포함한다. */
const NUMBER_TEXT = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([-+]?\d{1,3}))?$/
/** 지수의 허용 범위다. 가격 원문에는 이 범위를 넘는 지수가 없으므로, 넘으면 형식 오류로 본다. */
const MAX_EXPONENT = 40

/**
 * 원문 숫자 표기에 10의 거듭제곱을 곱한 값을 지수 없는 10진 문자열로 반환한다. 부동소수점을 사용하지 않고 소수점만
 * 옮기므로, 단위 환산(예: 1토큰당 센트를 100만 토큰당 USD로 바꾸는 10^4)에서 오차가 생기지 않는다. 형식이 틀리면
 * null이다.
 */
export function shiftDecimal(text: string, places: number): string | null {
  const match = NUMBER_TEXT.exec(text.trim())
  if (match === null) return null
  const exponent = Number(match[4] ?? '0') + places
  if (Math.abs(exponent) > MAX_EXPONENT) return null
  const digits = `${match[2]!}${match[3] ?? ''}`
  const point = match[2]!.length + exponent
  const shifted =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point >= digits.length
        ? `${digits}${'0'.repeat(point - digits.length)}`
        : `${digits.slice(0, point)}.${digits.slice(point)}`
  const [integer = '', fraction = ''] = shifted.split('.')
  const whole = integer.replace(/^0+(?=\d)/, '')
  const decimals = fraction.replace(/0+$/, '')
  const value = decimals === '' ? whole : `${whole}.${decimals}`
  return match[1] === '-' && /[1-9]/.test(value) ? `-${value}` : value
}

/** 두 숫자 표기가 같은 값인지 비교한다. 형식이 틀린 표기는 같지 않다. */
export function sameDecimal(left: string, right: string): boolean {
  const a = shiftDecimal(left, 0)
  return a !== null && a === shiftDecimal(right, 0)
}

export const isZeroDecimal = (text: string) => shiftDecimal(text, 0) === '0'

/**
 * 원문의 양자화 표기를 시장 차원의 형식(소문자·숫자·'.'·'_'·'-', 32자 이하)으로 바꾼다. 다른 글자는 '-'로 바꾸고,
 * 표기가 없거나 형식에 맞지 않으면 null이다. 예를 들어 'FP16/8 (weights only)'는 'fp16-8-weights-only'다.
 */
export function quantizationOf(text: unknown): string | null {
  if (typeof text !== 'string') return null
  const value = text
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return /^[a-z0-9][a-z0-9._-]{0,31}$/.test(value) ? value : null
}

/** 원문에 기간 할인이 표시되어 있다. 단가가 할인 전 가격인지 할인 뒤 가격인지 검토자가 확인해야 한다. */
export const DISCOUNT_ACTIVE: CandidateIssue = {
  code: 'SOURCE_DISCOUNT_ACTIVE',
  severity: 'warning',
  field: 'rate',
}

/** 원문의 단위 표기가 등록한 구조와 다르다. 값을 환산하지 않고 발행을 막는다. */
export const UNIT_CHANGED: CandidateIssue = {
  code: 'SOURCE_UNIT_CHANGED',
  severity: 'blocking',
  field: 'unitQuantity',
}

/** UNIX 초를 UTC 날짜(YYYY-MM-DD)로 바꾼다. 형식이 틀리면 null이다. */
export function utcDateOfSeconds(text: string): string | null {
  if (!/^\d{1,12}$/.test(text)) return null
  return new Date(Number(text) * 1000).toISOString().slice(0, 10)
}

/** 숫자 표기를 가격 정규화가 읽는 10진 표기로 바꾼다. 지수 표기만 바꾸고 다른 표기는 원문 그대로 둔다. 형식이 틀리면 null이다. */
export function decimalTextOf(text: string): string | null {
  const plain = shiftDecimal(text, 0)
  return plain === null || /[eE]/.test(text) ? plain : text.trim()
}
