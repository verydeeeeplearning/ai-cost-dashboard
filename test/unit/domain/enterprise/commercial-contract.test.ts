import { describe, expect, it } from 'vitest'
import {
  assertCommercialContractRevision,
  type CommercialContractRevision,
} from '@/domain/enterprise/commercial-contract'
import { metadata, uid, decisionScope, decisionPeriod, won } from './decision-fixtures'

const contract: CommercialContractRevision = {
  ...metadata(9001, 9000),
  ...decisionScope,
  name: '서비스 사용 가정',
  counterparty: '가상 공급자',
  status: 'hypothesis',
  currency: 'KRW',
  effectivePeriod: decisionPeriod,
  publicPriceReleaseId: 'public-prices-v1',
  executedAt: null,
  renewalNoticeAt: null,
  renewalNoticeTimeZone: null,
  termination: 'unknown',
  recognitionPolicyRevisionId: null,
  paymentEvents: [],
  evidence: [
    {
      scope: 'public',
      dataType: 'official_price',
      revisionId: 'prices-v1',
      applicabilityRevisionId: 'plan-v1',
    },
  ],
}
describe('상업 계약과 공개 가격의 독립 상태', () => {
  it('공개 가격은 가정을 체결 사실로 만들지 않는다', () => {
    expect(() => assertCommercialContractRevision(contract)).not.toThrow()
    expect(contract.status).toBe('hypothesis')
    expect(() =>
      assertCommercialContractRevision({
        ...contract,
        status: 'executed',
        executedAt: decisionPeriod.start,
      }),
    ).toThrow()
  })
  it('체결은 같은 조직의 고정 계약 근거를 요구하고 갱신 통보 시각에는 시간대가 필요하다', () => {
    const executed: CommercialContractRevision = {
      ...contract,
      status: 'executed',
      executedAt: decisionPeriod.start,
      evidence: [
        {
          ...decisionScope,
          scope: 'organization',
          dataType: 'commercial_contract',
          revisionId: uid(9010),
          applicabilityRevisionId: uid(9011),
        },
      ],
    }
    expect(() => assertCommercialContractRevision(executed)).not.toThrow()
    expect(() =>
      assertCommercialContractRevision({
        ...executed,
        evidence: executed.evidence.map((ref) => ({
          ...ref,
          scope: 'organization',
          dataType: 'commercial_contract',
          ...decisionScope,
          organizationId: uid(9999),
          revisionId: uid(9010),
          applicabilityRevisionId: uid(9011),
        })),
      }),
    ).toThrow()
    expect(() =>
      assertCommercialContractRevision({ ...executed, renewalNoticeAt: decisionPeriod.start }),
    ).toThrow()
    expect(() =>
      assertCommercialContractRevision({
        ...executed,
        renewalNoticeAt: decisionPeriod.start,
        renewalNoticeTimeZone: 'UTC',
      }),
    ).not.toThrow()
  })
  it('해지조건미확인인 체결자료에서 확정잔여의무를 만들지 않는다', () => {
    const executed: CommercialContractRevision = {
      ...contract,
      status: 'executed',
      executedAt: decisionPeriod.start,
      evidence: [
        {
          ...decisionScope,
          scope: 'organization',
          dataType: 'commercial_contract',
          revisionId: uid(9010),
          applicabilityRevisionId: uid(9011),
        },
      ],
    }
    const payment = {
      ...decisionScope,
      id: 'due-one',
      at: decisionPeriod.start,
      amount: won('-1000000'),
      kind: 'payment' as const,
      paymentStatus: 'due' as const,
      confidence: 'confirmed' as const,
      originRevision: { entityId: executed.entityId, revisionId: executed.id },
      evidence: executed.evidence,
    }
    expect(() =>
      assertCommercialContractRevision({ ...executed, paymentEvents: [payment] }),
    ).toThrow()
    expect(() =>
      assertCommercialContractRevision({
        ...executed,
        termination: 'non_cancellable',
        paymentEvents: [payment],
      }),
    ).not.toThrow()
  })
})
