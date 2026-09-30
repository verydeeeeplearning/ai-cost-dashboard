import type {
  AggregatorId,
  AggregatorObservation,
  CrossCheckDimension,
} from '@/application/platform/catalog/cross-check-aggregators'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { sourceText } from '../source-rows'
import { decimalTextOf, isZeroDecimal, shiftDecimal } from '../units/source-units'

export function aggregatorStructureChanged(name: string): SourceConnectorError {
  return new SourceConnectorError(
    'SOURCE_STRUCTURE_CHANGED',
    `${name} 응답의 구조가 등록한 구조와 다르다.`,
    false,
  )
}

/** 집계기 값의 소수점 자릿수 한도다. 계산에 사용하는 10진수 형식의 자릿수(12)와 같다. */
const MAX_FRACTION_DIGITS = 12

/**
 * 소수점 12자리를 넘는 값을 12자리로 반올림(half-up)한다. 집계기 파일에는 부동소수 오차(예: 0.04999999999999999)가
 * 섞여 있으므로, 비교 전에 계산 형식의 자릿수로 맞춘다. 끝의 0은 지운다.
 */
function roundedText(text: string): string {
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length <= MAX_FRACTION_DIGITS) return text
  const scaled = BigInt(`${whole}${fraction.slice(0, MAX_FRACTION_DIGITS)}`)
  const rounded = Number(fraction[MAX_FRACTION_DIGITS]) >= 5 ? scaled + 1n : scaled
  const digits = rounded.toString().padStart(MAX_FRACTION_DIGITS + 1, '0')
  const integer = digits.slice(0, -MAX_FRACTION_DIGITS)
  const decimals = digits.slice(-MAX_FRACTION_DIGITS).replace(/0+$/, '')
  return decimals === '' ? integer : `${integer}.${decimals}`
}

/**
 * 집계기 원문의 단가를 관측값으로 바꾼다. shift는 소수점을 옮기는 자릿수이며(1토큰당 단가는 6), 숫자가 아니거나
 * 0 이하인 값은 기록하지 않는다. 지수 표기는 정확한 10진 표기로 바꾸고, 소수점 12자리를 넘으면 반올림한다.
 */
export function observationOf(input: {
  readonly aggregator: AggregatorId
  readonly provider: string
  readonly model: string
  readonly dimension: CrossCheckDimension
  readonly value: unknown
  readonly shift?: number
}): AggregatorObservation | null {
  const text = sourceText(input.value)
  if (text === '' || text.startsWith('-')) return null
  const exact = input.shift === undefined ? decimalTextOf(text) : shiftDecimal(text, input.shift)
  if (exact === null || !/^\d+(\.\d+)?$/.test(exact)) return null
  const rate = roundedText(exact)
  if (isZeroDecimal(rate)) return null
  return {
    aggregator: input.aggregator,
    provider: input.provider,
    model: input.model,
    dimension: input.dimension,
    rate,
  }
}
