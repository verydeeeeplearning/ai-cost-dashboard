import { describe, expect, it } from 'vitest'
import {
  presentationScalar,
  presentationBusinessValue,
  presentationFlatRows,
  presentationCsv,
} from '@/presentation/enterprise/presentation-values'
describe('고객 화면과 CSV의 업무 값', () => {
  it.each([
    { status: 'calculated', value: '950', datumBasis: 'assumed' },
    { status: 'unknown', reasonCode: 'SAMPLE_SCOPE_INCOMPLETE' },
  ])('실적 고정 개정의 유효 결과 판정을 화면과 CSV에 보존한다: $status', (outcome) => {
    const source = {
      revision: { id: 'fixed-measurement', measurementKind: 'outcome', records: [] },
      outcome,
    }
    const original = structuredClone(source)
    const value = presentationBusinessValue(source) as Record<string, unknown>
    expect(value.outcome).toEqual(outcome)
    const csv = presentationCsv(presentationFlatRows(value))
    expect(csv).toContain(outcome.status === 'calculated' ? '950' : 'SAMPLE_SCOPE_INCOMPLETE')
    expect(source).toEqual(original)
  })
  it('원천의 내부 표시는 고객 출력에서 분리하고 지급·편익의 제한은 유지한다', () => {
    const value = presentationScalar(
      '서버 고정 합성 청구 원천이다. 청구 금액은 지급 현금·편익을 증명하지 않는다.',
    )
    expect(value).not.toContain('합성')
    expect(value).toContain('청구 금액은 지급 현금·편익을 증명하지 않습니다.')
  })
  it('원문을 바꾸지 않고 미산정·부분합·음수·통화·기간을 보존한다', () => {
    const source = {
      dataMode: 'demo',
      syntheticDependency: true,
      revision: {
        id: 'fixed',
        serviceId: 's1',
        period: {
          start: '2026-10-01T00:00:00+09:00',
          end: '2026-11-01T00:00:00+09:00',
          timeZone: 'Asia/Seoul',
        },
        cost: {
          status: 'unknown',
          reasonCode: 'MISSING_COST',
          knownPartial: { amount: '-12.50', currency: 'USD' },
        },
      },
      displayServiceNames: { s1: '사내 문서 검색' },
    }
    const original = structuredClone(source),
      value = presentationBusinessValue(source),
      csv = presentationCsv(presentationFlatRows(value))
    expect(source).toEqual(original)
    expect(csv).toContain('미확인')
    expect(csv).toContain('MISSING_COST')
    expect(csv).toContain('"-12.50"')
    expect(csv).toContain('USD')
    expect(csv).toContain('+09:00')
    expect(csv).toContain('사내 문서 검색')
    expect(csv).not.toMatch(/dataMode|syntheticDependency|displayServiceNames|demo/)
  })
  it('수식으로 해석할 문자열을 차단하고 한국어·따옴표·줄바꿈과 BOM을 보존한다', () => {
    const csv = presentationCsv([['=1+1', ' -2+3', '@SUM(A1)', '-12.5', '검토 "완료"\n다음 기간']])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"\' -2+3"')
    expect(csv).toContain('"-12.5"')
    expect(csv).toContain('검토 ""완료""\n다음 기간')
  })
})
