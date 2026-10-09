import { describe, expect, it } from 'vitest'
import {
  readCustomerReviewPublicDraft,
  customerReviewCreateBody,
} from '@/app/enterprise/server/customer-review-public-reference-draft'
const reference = {
  kind: 'gpu_price' as const,
  revisionId: 'gpu-prices-2026-10',
  entryId: 'aws-h100-on-demand',
}
describe('초기 입력서의 공개 고정 참조 초안', () => {
  it('실제 bundle 식별자의 pointer만 운반하며 공개 금액·권리·demo 내부값을 요청에 복제하지 않는다', () => {
    expect(customerReviewCreateBody('PF-Q4', JSON.stringify([reference]))).toEqual({
      fixtureId: 'PF-Q4',
      publicReferences: [reference],
    })
    expect(customerReviewCreateBody('PF-Q4', '[]')).toEqual({ fixtureId: 'PF-Q4' })
  })
  it('미완성 JSON, 중복, 최신/합성 식별자와 숨은 금액·권리 필드를 거부하고 입력 문자열을 변경하지 않는다', () => {
    for (const text of [
      '[',
      '{}',
      JSON.stringify([reference, reference]),
      JSON.stringify([{ ...reference, revisionId: 'latest' }]),
      JSON.stringify([{ ...reference, revisionId: 'synthetic:gpu' }]),
      JSON.stringify([{ ...reference, hourlyPerGpu: '6.88' }]),
      JSON.stringify([{ ...reference, rights: 'allowed' }]),
    ]) {
      const original = text
      expect(readCustomerReviewPublicDraft(text)).toBeNull()
      expect(() => customerReviewCreateBody('PF-Q4', text)).toThrow()
      expect(text).toBe(original)
    }
  })
})
