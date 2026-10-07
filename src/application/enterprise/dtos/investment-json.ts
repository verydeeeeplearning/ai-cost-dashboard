import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
/** HTTP·해시 경계에서 값 객체를 고정 문자열로 변환한다. */
export function investmentToJson(value: unknown): unknown {
  if (value instanceof Money) return { amount: value.amount.toString(), currency: value.currency }
  if (value instanceof Decimal) return value.toString()
  if (Array.isArray(value)) return value.map(investmentToJson)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, investmentToJson(item)]),
    )
  return value
}
