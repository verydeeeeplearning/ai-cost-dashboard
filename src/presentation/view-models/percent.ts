import { shiftDecimalPoint } from './decimal-text'

/** 화면에 입력한 백분율을 시나리오의 비율로 바꾼다. 형식이 잘못된 입력은 그대로 전달해 입력 검사가 알리게 한다. */
export function percentToRatio(percent: string): string {
  return shiftDecimalPoint(percent, -2) ?? percent
}

/** 시나리오의 비율을 화면의 백분율로 바꾼다. */
export function ratioToPercent(ratio: string): string {
  return shiftDecimalPoint(ratio, 2) ?? ratio
}
