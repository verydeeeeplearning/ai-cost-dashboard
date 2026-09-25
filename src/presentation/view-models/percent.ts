const PLAIN_DECIMAL = /^(\d+)(?:\.(\d+))?$/

/**
 * 10진 문자열의 소수점을 옮긴다. 문자열만 다루므로 부동소수점 오차가 없다.
 * places가 양수이면 오른쪽(×10^places), 음수이면 왼쪽(÷10^-places)으로 옮긴다.
 */
function shiftDecimalPoint(text: string, places: number): string | undefined {
  const match = PLAIN_DECIMAL.exec(text)
  if (match === null) {
    return undefined
  }
  const integer = match[1] ?? ''
  const fraction = match[2] ?? ''
  const point = integer.length + places
  const digits = `${'0'.repeat(Math.max(-point, 0))}${integer}${fraction}`.padEnd(
    Math.max(point, 0),
    '0',
  )
  const split = Math.max(point, 0)
  const integerPart = digits.slice(0, split).replace(/^0+(?=\d)/, '') || '0'
  const fractionPart = digits.slice(split).replace(/0+$/, '')
  return fractionPart === '' ? integerPart : `${integerPart}.${fractionPart}`
}

/** 화면에 입력한 백분율을 시나리오의 비율로 바꾼다. 형식이 잘못된 입력은 그대로 전달해 입력 검사가 알리게 한다. */
export function percentToRatio(percent: string): string {
  return shiftDecimalPoint(percent, -2) ?? percent
}

/** 시나리오의 비율을 화면의 백분율로 바꾼다. */
export function ratioToPercent(ratio: string): string {
  return shiftDecimalPoint(ratio, 2) ?? ratio
}
