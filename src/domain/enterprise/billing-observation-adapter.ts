import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  actualRecordIssues,
  type ActualRecordFields,
} from '@/domain/platform/billing/actual-record'
import type { ActualCostObservation, ActualCostBasis } from './actuals-comparison'
/** 청구 원열·부호·비용 종류와 UTC 구간은 그대로 보존하고 서비스 매핑은 별도 메타데이터입니다. */
export function billingCostObservation(
  original: ActualRecordFields,
  mapping: Omit<ActualCostBasis, 'currency' | 'period'> & {
    readonly economicEventId: string
    readonly complete: boolean
  },
): { readonly original: ActualRecordFields; readonly observation: ActualCostObservation | null } {
  if (actualRecordIssues(original).length > 0)
    throw new InvalidInputError('original', '청구 원열의 기존 검증을 통과해야 합니다.')
  if (original.recordKind !== 'cost') return { original, observation: null }
  return {
    original,
    observation: {
      ...mapping,
      period: {
        start: `${original.periodStart}T00:00:00.000Z`,
        end: `${original.periodEnd}T00:00:00.000Z`,
        timeZone: 'UTC',
      },
      currency: original.currency,
      amount: original.amount,
      representation: original.costKind as ActualCostObservation['representation'],
    },
  }
}
