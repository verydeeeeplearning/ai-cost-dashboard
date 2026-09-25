import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

export const d = (text: string): Decimal => Decimal.parse(text)

export const usd = (text: string): Money => Money.of(Decimal.parse(text), 'USD')
