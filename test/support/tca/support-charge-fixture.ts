import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import type {
  SupportChargeInput,
  SupportChargeBaseLine,
  SupportChargePolicy,
} from '@/domain/tca/support-charge'

export const supportId = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
export const supportPeriod = {
  start: '2026-10-01T00:00:00Z',
  end: '2026-11-01T00:00:00Z',
  timeZone: 'UTC',
}
export const supportScope = { organizationId: supportId(201), dataMode: 'demo' as const }
export function supportBaseLine(n: number, amount: string): SupportChargeBaseLine {
  return {
    ...supportScope,
    lineId: supportId(n),
    period: { ...supportPeriod },
    currency: 'USD',
    unit: 'money',
    cost: calculatedCost(Money.of(Decimal.parse(amount), 'USD')),
    dependsOnLineIds: [],
  }
}
/** 공개 계약이 아닌 독립 합성 지원료 정책입니다. */
export function supportFixture(base = '1000'): Omit<SupportChargeInput, 'policy'> & {
  policy: Extract<SupportChargePolicy, { kind: 'graduated' | 'volume' }>
} {
  return {
    ...supportScope,
    supportLineId: supportId(999),
    period: { ...supportPeriod },
    currency: 'USD',
    baseLineIds: [supportId(1)],
    lines: [supportBaseLine(1, base), supportBaseLine(2, '500')],
    policy: {
      version: 1,
      currency: 'USD',
      rateBasis: 'declared_assumption',
      minimumAmount: null,
      maximumAmount: null,
      kind: 'graduated',
      tiers: [
        { upTo: '1000', rate: '0.1' },
        { upTo: '5000', rate: '0.05' },
        { upTo: null, rate: '0.02' },
      ],
    },
  }
}
