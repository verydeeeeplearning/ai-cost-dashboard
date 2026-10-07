import { InvalidInputError } from '@/domain/errors/domain-error'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'

export function nonNegative(value: string, field: string): Decimal {
  const parsed = parseEnterpriseDecimal(value, field)
  if (parsed.isNegative()) throw new InvalidInputError(field, '0 이상의 값이 필요합니다.')
  return parsed
}
export function fraction(value: string, field: string): Decimal {
  const parsed = nonNegative(value, field)
  if (parsed.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, '비율은 0~1이어야 합니다.')
  return parsed
}
export function integer(value: number, field: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum)
    throw new InvalidInputError(field, '허용 범위의 정수가 필요합니다.')
  return value
}
export function text(value: string, field: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 200)
    throw new InvalidInputError(field, '200자 이하의 식별자가 필요합니다.')
}
