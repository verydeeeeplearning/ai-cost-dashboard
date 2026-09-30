import { MAX_DECIMAL_TEXT_LENGTH } from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import { Decimal } from '@/domain/value-objects/decimal'

// 입력 검사가 함께 사용하는 오류 항목과 10진 문자열 검사다. 시나리오 입력 검사와 하드웨어 대안 검사가 같은 오류
// 코드를 반환한다.

export function issue(path: string, code: string, message: string): FieldIssue {
  return { path, code, message }
}

/** 10진 문자열을 해석한다. 형식이 잘못되었으면, 값이 없다. */
export function parseDecimal(text: string): Decimal | undefined {
  try {
    return Decimal.parse(text)
  } catch {
    return undefined
  }
}

/** 0 이상 또는 지정한 범위의 10진 문자열인지 검사한다. */
export function decimalIssues(
  text: string | undefined,
  path: string,
  range: { readonly min?: Decimal; readonly max?: Decimal; readonly positive?: boolean },
): FieldIssue[] {
  if (text === undefined) {
    return [issue(path, 'MISSING', '값이 없다')]
  }
  if (text.length > MAX_DECIMAL_TEXT_LENGTH) {
    return [issue(path, 'TOO_LONG', `${MAX_DECIMAL_TEXT_LENGTH}자 이하로 입력한다`)]
  }
  const value = parseDecimal(text)
  if (value === undefined) {
    return [issue(path, 'INVALID_DECIMAL', '10진 숫자 형식이 아니다')]
  }
  const tooSmall =
    (range.positive === true && !value.isPositive()) ||
    (range.min !== undefined && value.compare(range.min) < 0)
  const tooLarge = range.max !== undefined && value.compare(range.max) > 0
  return tooSmall || tooLarge ? [issue(path, 'OUT_OF_RANGE', '허용 범위를 벗어났다')] : []
}

export function oneOf<T extends string>(value: string, allowed: readonly T[]): value is T {
  return (allowed as readonly string[]).includes(value)
}
