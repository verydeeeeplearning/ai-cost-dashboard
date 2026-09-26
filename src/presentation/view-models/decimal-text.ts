const PLAIN_DECIMAL = /^(\d+)(?:\.(\d+))?$/

/** 자릿수 구분 쉼표와 공백을 지운다. 예를 들어 '1,355.05'는 '1355.05'다. 입력 칸의 값을 검사하기 전에 사용한다. */
export function compactDecimalText(text: string): string {
  return text.replace(/[,\s]/g, '')
}

/**
 * 10진 문자열의 소수점을 옮긴다. 문자열만 다루므로 부동소수점 오차가 없다.
 * places가 양수이면 오른쪽(×10^places), 음수이면 왼쪽(÷10^-places)으로 옮긴다.
 */
export function shiftDecimalPoint(text: string, places: number): string | undefined {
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
