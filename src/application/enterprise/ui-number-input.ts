import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
export { MAX_DECIMAL_TEXT_LENGTH }
export function editorAmountValid(text: string, chargeType: string): boolean {
  try {
    if (text.length > MAX_DECIMAL_TEXT_LENGTH) return false
    const value = Decimal.parse(text)
    return chargeType === 'credit' || chargeType === 'refund'
      ? !value.isPositive()
      : chargeType === 'adjustment' || !value.isNegative()
  } catch {
    return false
  }
}
export function editorNonNegative(text: string): boolean {
  try {
    return !Decimal.parse(text).isNegative()
  } catch {
    return false
  }
}
export function editorUnitInterval(text: string): boolean {
  try {
    const value = Decimal.parse(text)
    return !value.isNegative() && value.compare(Decimal.ONE) <= 0
  } catch {
    return false
  }
}
export function editorQuantityAmount(quantity: string, rate: string, divisor: string): string {
  const q = Decimal.parse(quantity),
    r = Decimal.parse(rate),
    d = Decimal.parse(divisor)
  if (q.isNegative() || !d.isPositive()) throw new Error('INVALID_QUANTITY_RATE')
  return q.times(r).dividedBy(d).toString()
}
export function editorAmountsEqual(left: string, right: string): boolean {
  return Decimal.parse(left).equals(Decimal.parse(right))
}
export function editorMinutesToHours(minutes: string): string {
  return Decimal.parse(minutes).dividedBy(Decimal.fromInteger(60)).toString()
}
