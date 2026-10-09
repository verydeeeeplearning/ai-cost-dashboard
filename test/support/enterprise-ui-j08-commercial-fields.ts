import type { ContractFields } from '@/application/enterprise/use-cases/investments'
import type { EnterpriseEvidenceRef, EnterprisePeriod } from '@/domain/enterprise/context'
import type { RevenueRow } from '@/domain/enterprise/revenue-dataset'
/** 체결·확정 지급 사실을 만들지 않는 합성 견적이다. */
export function j08QuoteFields(
  period: EnterprisePeriod,
  evidence: EnterpriseEvidenceRef,
): ContractFields {
  return {
    name: '합성 견적 · 체결·지급 미확인',
    counterparty: 'Local synthetic supplier',
    status: 'quote',
    currency: 'USD',
    effectivePeriod: period,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'unknown',
    recognitionPolicyRevisionId: null,
    paymentEvents: [],
    evidence: [evidence],
  }
}
/** 원매출·할인·환불·인식 매출을 분리한 가정 행이며 실제 고객 매출이 아니다. */
export function j08RevenueRows(period: EnterprisePeriod): readonly RevenueRow[] {
  return [
    {
      transactionKey: 'synthetic-revenue-1',
      transactionAt: period.start,
      servicePeriod: period,
      currency: 'USD',
      gross: '10',
      discount: '1',
      refund: '2',
      recognized: '7',
      recognitionPolicy: 'service_period',
      unit: 'effective_completion',
      quantity: '1',
    },
  ]
}
