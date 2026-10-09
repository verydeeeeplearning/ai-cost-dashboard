import { describe, expect, it } from 'vitest'
import {
  providerRating,
  assertProviderApplicationFields,
} from '@/domain/providers/provider-evidence-applicability'
import {
  providerPriceSubtotal,
  assertProviderOfferingFields,
} from '@/domain/providers/provider-offering'
describe('공급상품의 독립 근거 적용과 미평가 상태', () => {
  it('평가 없으면 점수·등급·순위는 null이다', () => {
    expect(providerRating(null)).toEqual({
      status: 'unknown',
      score: null,
      grade: null,
      rank: null,
    })
  })
  it('unknown에 임의 0점이나 최하 등급을 넣지 못한다', () => {
    expect(() =>
      assertProviderApplicationFields({
        channel: 'public_assessment',
        status: 'unknown',
        reason: '평가 없음',
        evidence: null,
        assessment: { score: '0', grade: 'F' },
        measurement: null,
        differences: [],
      }),
    ).toThrow()
  })
  it('기술 적용은 공개 평가 점수를 만들지 않는다', () => {
    expect(() =>
      assertProviderApplicationFields({
        channel: 'technical_measurement',
        status: 'exact',
        reason: '고정 측정',
        evidence: {
          context: { scope: 'public' },
          evidenceRevisionId: '00000000-0000-4000-8000-000000000111',
          applicabilityRevisionId: '00000000-0000-4000-8000-000000000112',
        },
        assessment: { score: '90', grade: 'A' },
        measurement: null,
        differences: [],
      }),
    ).toThrow()
  })
  it('가격 subtotal은 평가와 독립된 Decimal 계산이다', () => {
    expect(providerPriceSubtotal('6.88', '46720')).toBe('321433.6')
    expect(() => providerPriceSubtotal('6.88', '-1')).toThrow()
  })
  it('공급상품에는 지역·SKU·지원 범위가 필요하다', () => {
    expect(() =>
      assertProviderOfferingFields({
        providerKey: 'supplier-a',
        providerName: '공급자 A',
        region: '',
        sku: 'H100-on-demand',
        gpuModel: 'H100',
        supportScope: 'unknown',
        supportDetails: null,
        provenance: { sourceKind: 'official_price', syntheticDependency: false },
      }),
    ).toThrow()
  })
})
