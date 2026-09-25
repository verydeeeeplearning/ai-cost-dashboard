import { shiftDecimalPoint } from './decimal-text'

// 처리량 입력은 10억(B) 토큰 단위로 받는다. 소수점만 옮기는 문자열 변환이므로 부동소수점 오차가 없다.

const BILLION_PLACES = 9

/** B 단위 입력을 토큰 수로 바꾼다. 형식이 잘못된 입력은 그대로 전달해 입력 검사가 알리게 한다. */
export function billionsToTokens(billions: string): string {
  const text = billions.trim()
  return shiftDecimalPoint(text, BILLION_PLACES) ?? text
}

/** 토큰 수를 B 단위로 바꾼다. */
export function tokensToBillions(tokens: string): string {
  return shiftDecimalPoint(tokens, -BILLION_PLACES) ?? tokens
}
