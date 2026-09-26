import {
  MAX_DECIMAL_FRACTION_DIGITS,
  MAX_DECIMAL_TEXT_LENGTH,
} from '@/application/dtos/scenario-input'
import { shiftDecimalPoint } from './decimal-text'

/**
 * 백분율 입력 칸의 최대 길이다. 백분율을 비율로 바꾸면 긴 입력은 최대 2자가 늘어나므로('1.5' → '0.015'), 시나리오의 10진
 * 문자열 길이 제한보다 2자 짧게 받는다. 따라서 입력 칸이 받은 값은 공유 링크에 기록할 수 있다.
 */
export const MAX_PERCENT_TEXT_LENGTH = MAX_DECIMAL_TEXT_LENGTH - 2

/** 백분율의 소수 자릿수 상한이다. 비율로 바꾸면 소수 자릿수가 2자리 늘어나 계산 엔진의 상한(12자리)에 이른다. */
export const MAX_PERCENT_FRACTION_DIGITS = MAX_DECIMAL_FRACTION_DIGITS - 2

/** 백분율 입력의 소수 자릿수가 상한을 넘는지다. 숫자 형식이 아닌 입력은 입력 검사가 알리므로 false다. */
export function percentPrecisionExceeded(percent: string): boolean {
  return fractionDigitsOf(percent) > MAX_PERCENT_FRACTION_DIGITS
}

/** 10진 입력(예: 여유율)의 소수 자릿수가 계산 엔진의 상한을 넘는지다. 숫자 형식이 아닌 입력은 false다. */
export function decimalPrecisionExceeded(text: string): boolean {
  return fractionDigitsOf(text) > MAX_DECIMAL_FRACTION_DIGITS
}

/** 숫자 입력의 소수 자릿수다. 소수점이 없거나 숫자 형식이 아니면 0이다. */
function fractionDigitsOf(text: string): number {
  return /^\d+\.(\d+)$/.exec(text.trim())?.[1]?.length ?? 0
}

/** 화면에 입력한 백분율을 시나리오의 비율로 바꾼다. 형식이 잘못된 입력은 그대로 전달해 입력 검사가 알리게 한다. */
export function percentToRatio(percent: string): string {
  return shiftDecimalPoint(percent, -2) ?? percent
}

/** 시나리오의 비율을 화면의 백분율로 바꾼다. */
export function ratioToPercent(ratio: string): string {
  return shiftDecimalPoint(ratio, 2) ?? ratio
}
