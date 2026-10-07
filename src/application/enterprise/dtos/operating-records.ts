import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
export type OperatingJson =
  | null
  | boolean
  | number
  | string
  | readonly OperatingJson[]
  | { readonly [key: string]: OperatingJson }
/** 화면의 browser 저장 DTO와 독립된 서버 직렬화다. Decimal은 손실 없이 문자열로 반환한다. */
export function operatingToJson(value: unknown): OperatingJson {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value
  if (value instanceof Decimal) return value.toString()
  if (value instanceof Money) return { amount: value.amount.toString(), currency: value.currency }
  if (Array.isArray(value)) return value.map(operatingToJson)
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, operatingToJson(item)]),
    )
  throw new Error('지원하지 않는 운영 자료 형식입니다.')
}
