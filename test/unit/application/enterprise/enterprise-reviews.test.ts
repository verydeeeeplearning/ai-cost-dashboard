import { describe, it, expect } from 'vitest'
import { enterpriseReviewFilterSchema } from '@/infrastructure/persistence/enterprise-review-schema'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { reviewCsvCell } from '@/application/enterprise/use-cases/export-portfolio-review'

describe('전사 검토의 strict 입력·서명·CSV 경계', () => {
  it('역전 기간·unknown target·unknown 상태·과도 limit를 거부한다', () => {
    for (const fields of [
      { period: { start: '2026-11-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' } },
      { targetKind: 'unknown' },
      { status: 'paid_by_customer' },
      { limit: 101 },
      { search: 'x'.repeat(201) },
    ]) {
      expect(enterpriseReviewFilterSchema.safeParse(fields).success).toBe(false)
    }
  })
  it('서명 변조·빈 key·초과 token을 거부한다', async () => {
    expect(() => new HmacEnterpriseReviewCursor(new Uint8Array(1))).toThrow()
    const cursor = new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(91)),
      token = await cursor.sign('synthetic payload')
    expect(await cursor.verify(token)).toBe('synthetic payload')
    expect(await cursor.verify(token.slice(0, -2) + 'zz')).toBeNull()
    expect(await cursor.verify('x'.repeat(5000))).toBeNull()
  })
  it.each(['=1+2', '+SUM(A1:A9)', '-10+20', '@SUM(1)', '\t=1', '\r+1', ' \n=1'])(
    'CSV 수식 셀 %s를 따옴표와 텍스트 prefix로 직렬화한다',
    (text) => {
      expect(reviewCsvCell(text)).toBe('"\'' + text.replaceAll('"', '""') + '"')
    },
  )
  it('CSV의 쉼표·인용문·개행을 보존하고 정상 0을 미산정으로 바꾸지 않는다', () => {
    expect(reviewCsvCell('a,"b"\nc')).toBe('"a,""b""\nc"')
    expect(reviewCsvCell('0')).toBe('"0"')
  })
})
