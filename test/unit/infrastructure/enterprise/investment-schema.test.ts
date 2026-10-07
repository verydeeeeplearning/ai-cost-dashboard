import { describe, expect, it } from 'vitest'
import {
  resourcePoolRevisionSchema,
  commercialContractRevisionSchema,
  portfolioRevisionSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { metadata, decisionScope, decisionPeriod } from '../../domain/enterprise/decision-fixtures'
import { portfolioFixture } from '../../domain/enterprise/portfolio-fixtures'

describe('투자 고정 개정의 엄격 parser', () => {
  const pool = {
    ...metadata(700, 701),
    ...decisionScope,
    name: '공통 GPU',
    lifecycle: 'planned',
    kind: 'gpu',
    period: decisionPeriod,
    unit: 'gpu_hour',
    populationId: 'pool-1',
    capacity: null,
    currency: 'KRW',
    costLines: [],
  }
  it('계획 자원의 미확인 용량을 보존하며 추가 필드와 다른 단위를 거부한다', () => {
    expect(resourcePoolRevisionSchema.parse(pool).capacity).toBeNull()
    expect(resourcePoolRevisionSchema.safeParse({ ...pool, claimedUtilization: '0' }).success).toBe(
      false,
    )
    expect(
      resourcePoolRevisionSchema.safeParse({
        ...pool,
        capacity: { value: '40', unit: 'token', period: decisionPeriod, populationId: 'pool-1' },
      }).success,
    ).toBe(false)
  })
  it('공개 가격만으로 체결 계약을 만들지 못한다', () => {
    expect(
      commercialContractRevisionSchema.safeParse({
        ...metadata(710, 711),
        ...decisionScope,
        name: 'GPU',
        counterparty: '공급사',
        status: 'executed',
        currency: 'KRW',
        effectivePeriod: decisionPeriod,
        publicPriceReleaseId: 'price-v1',
        executedAt: decisionPeriod.start,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'unknown',
        recognitionPolicyRevisionId: null,
        paymentEvents: [],
        evidence: [
          {
            scope: 'public',
            dataType: 'official_price',
            revisionId: 'price-v1',
            applicabilityRevisionId: 'policy-v1',
          },
        ],
      }).success,
    ).toBe(false)
  })
  it('조합 Money를 문자열 금액으로 읽고 알 수 없는 정책 필드를 거부한다', () => {
    const value = portfolioRevisionSchema.parse(portfolioFixture([0]))
    expect(value.constraints[0]!.kind).toBe('cash')
    expect(
      portfolioRevisionSchema.safeParse({ ...portfolioFixture([0]), approved: true }).success,
    ).toBe(false)
  })
})
