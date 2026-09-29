import { describe, expect, it } from 'vitest'
import { gpuPriceSourceText } from '@/presentation/view-models/gpu-price-source'

describe('gpuPriceSourceText', () => {
  it.each([
    [{ source: 'org_quote' as const }, '조직 견적'],
    [
      { source: 'public_list' as const, provider: 'Nebius', asOf: '2026-09-29' },
      '공개 임대 가격 · Nebius · 2026-09-29 조회',
    ],
    [
      { source: 'public_list' as const, provider: 'CoreWeave', asOf: '2026-06' },
      '공개 임대 가격 · CoreWeave · 2026-06 기준',
    ],
    [
      { source: 'reference_estimate' as const, provider: 'SemiAnalysis', asOf: '2026-09-29' },
      '참고 추정가(SemiAnalysis) · 2026-09-29 조회',
    ],
  ])('가격 출처 %o는 "%s"로 표시한다', (input, expected) => {
    expect(gpuPriceSourceText(input)).toBe(expected)
  })
})
