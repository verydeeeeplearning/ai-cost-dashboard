import type { EnterpriseEvidenceRequirement } from './use-cases/list-required-evidence'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
export const ENTERPRISE_EVIDENCE_FIXTURE_IDS = [
  'PF-Q4',
  'B-CASH',
  'OPS-MONTH',
  'P-PRODUCT',
] as const
export type EnterpriseEvidenceFixtureId = (typeof ENTERPRISE_EVIDENCE_FIXTURE_IDS)[number]
export interface EnterpriseEvidenceDemoFixture {
  readonly id: EnterpriseEvidenceFixtureId
  readonly fixtureRevisionId: string
  readonly period: EnterprisePeriod
  readonly scopeId: string
  readonly eventNamespace: string
  readonly provenance: {
    readonly sourceKind: 'synthetic_fixture'
    readonly syntheticDependency: true
  }
  readonly requirements: readonly EnterpriseEvidenceRequirement[]
  readonly inputs: Readonly<Record<string, string>>
}
const need = (
  key: string,
  question: string,
  ownerRole: string,
  fields: readonly string[],
): EnterpriseEvidenceRequirement => ({
  key,
  question,
  ownerRole,
  requiredFields: fields,
  missingReason: '실제 고객 자료는 미입수입니다. 현재 시연은 합성 가정에 의존합니다.',
  fixed: null,
  disposition: 'required',
})
/** 예시마다 기간·업무 범위·원천 사건 namespace를 구분합니다. 실제 고객 seed를 생성하지 않습니다. */
export function enterpriseEvidenceDemoFixture(
  id: EnterpriseEvidenceFixtureId,
): EnterpriseEvidenceDemoFixture {
  const quarter = {
    start: '2026-10-01T00:00:00Z',
    end: '2027-01-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  }
  const month = { ...quarter, end: '2026-11-01T00:00:00Z' }
  const entries: Record<
    EnterpriseEvidenceFixtureId,
    Pick<EnterpriseEvidenceDemoFixture, 'period' | 'requirements' | 'inputs'>
  > = {
    'PF-Q4': {
      period: quarter,
      requirements: [
        need('investment', '투자 한도와 같은 기간의 증분 현금은 얼마인가요?', '재무 책임자', [
          'investmentLimit',
          'incrementalCash',
          'dependencies',
        ]),
      ],
      inputs: { investmentLimit: '120000000', sharedSetup: '20000000', discountRate: '0.08' },
    },
    'B-CASH': {
      period: quarter,
      requirements: [
        need('contract', '실제 현금·기간 원가·남은 계약 의무는 어떻게 다른가요?', '계약 책임자', [
          'paymentEvents',
          'servicePeriod',
          'terminationTerms',
        ]),
      ],
      inputs: { prepaidCash: '60000000', serviceMonths: '12', monthlyExpense: '5000000' },
    },
    'OPS-MONTH': {
      period: month,
      requirements: [
        need('quality', '같은 모집단에서 품질과 사람 공수를 확인했나요?', '업무 책임자', [
          'qualityPopulation',
          'acceptedOutcomes',
          'reviewMinutes',
        ]),
      ],
      inputs: {
        uniqueItems: '20000',
        retryRate: '0.1',
        inputTokensPerCall: '3000',
        outputTokensPerCall: '500',
        adoptionRate: '0.7',
      },
    },
    'P-PRODUCT': {
      period: month,
      requirements: [
        need('revenue', '고객 상품의 매출·지원·환불 조건이 확인됐나요?', '상품 책임자', [
          'recognizedRevenue',
          'supportHours',
          'refunds',
        ]),
      ],
      inputs: { seats: '250', pricePerSeat: '30000', supportHours: '80', refundRate: '0.02' },
    },
  }
  const entry = entries[id]
  if (entry === undefined) throw new Error('정의한 합성 fixture가 필요합니다.')
  return {
    id,
    fixtureRevisionId: `DEMO-${id}-r1`,
    scopeId: `demo:${id}`,
    eventNamespace: `synthetic:${id}:r1`,
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
    ...entry,
  }
}
