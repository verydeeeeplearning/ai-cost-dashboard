import { describe, expect, it } from 'vitest'
import { projectPublicPriceLine } from '@/application/tca/public-price-source'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { fixture, id } from '../../domain/tca/ledger-fixture'

const price: PriceRevision = {
  id: id(710),
  scope: { kind: 'public' },
  logicalKey: 'gpu-hour:demo',
  modelId: null,
  optionId: 'demo-gpu',
  provider: 'synthetic-fixture',
  channel: 'direct',
  region: 'demo',
  dimension: 'gpu_hour',
  unitQuantity: '1',
  rate: '6.88',
  currency: 'USD',
  conditions: { billingPeriod: 'hour' },
  effectiveFrom: '2026-01-01',
  effectiveUntil: null,
  effectiveDateStatus: 'confirmed',
  evidenceIds: [id(711)],
  conversionFxRevisionId: null,
  contentHash: 'a'.repeat(64),
}
const evidence = {
  scope: 'public' as const,
  revisionId: id(712),
  applicabilityRevisionId: id(713),
  dataType: 'official_price' as const,
}
const input = {
  evidence,
  quantity: '720',
  servicePeriod: fixture().boundary.period,
  cashDate: null,
  recognitionPolicy: 'as_reported' as const,
  ownerRole: 'finance',
  scope: { kind: 'unallocated' as const },
  taxRecoverable: null,
}
describe('고정 공개 가격과 선언 수량의 비용 원천 투영', () => {
  it('시간당6.88×720을4953.6USD로 산정하며 실제 관측 라벨을 만들지 않는다', () => {
    const line = projectPublicPriceLine(price, input)
    expect(line.originalAmount).toMatchObject({ status: 'calculated', value: { currency: 'USD' } })
    if (line.originalAmount.status !== 'calculated') throw new Error('합성 oracle 오류')
    expect(line.originalAmount.value.amount.toString()).toBe('4953.6')
    expect(line).toMatchObject({
      origin: 'public_rate_estimate',
      evidenceLevel: 'mixed',
      provenance: { sourceKind: 'official_price', syntheticDependency: true },
      categoryId: 'compute',
      quantity: { value: '720', unit: 'gpu_hour' },
      rateUnitQuantity: '1',
      evidence: [evidence],
    })
  })
  it('확인된0수량은0이고 단가의 적용일 미확인은 같은 부분금액의 unknown이다', () => {
    const zero = projectPublicPriceLine(price, { ...input, quantity: '0' })
    expect(zero.originalAmount.status).toBe('calculated')
    if (zero.originalAmount.status === 'calculated')
      expect(zero.originalAmount.value.isZero()).toBe(true)
    const unknown = projectPublicPriceLine(
      { ...price, effectiveFrom: null, effectiveDateStatus: 'unknown' },
      input,
    )
    expect(unknown.originalAmount.status).toBe('unknown')
    if (unknown.originalAmount.status === 'unknown') {
      expect(unknown.originalAmount.reasonCode).toBe('PRICE_EFFECTIVE_DATE_UNCONFIRMED')
      expect(unknown.originalAmount.knownPartial?.amount.toString()).toBe('4953.6')
    }
  })
  it('계약·시간창·컨텍스트 조건의 미확인을 계산된 전체 금액으로 바꾸지 않는다', () => {
    for (const conditions of [
      { commitmentMonths: 12 },
      { batch: true },
      { contextTokens: { from: 100, until: 200 } },
      { minimumSeats: 1000 },
    ]) {
      const line = projectPublicPriceLine({ ...price, conditions }, input)
      expect(line.originalAmount).toMatchObject({
        status: 'unknown',
        reasonCode: 'PRICE_CONDITIONS_UNCONFIRMED',
      })
    }
  })
  it('토큰 분모 백만을 보존하며 월 좌석과 GPU 분류를 구분한다', () => {
    const token = projectPublicPriceLine(
      { ...price, dimension: 'input_token', rate: '2.5', unitQuantity: '1000000', conditions: {} },
      { ...input, quantity: '2000000' },
    )
    expect(token.categoryId).toBe('model_api')
    if (token.originalAmount.status !== 'calculated') throw new Error('토큰 oracle 오류')
    expect(token.originalAmount.value.amount.toString()).toBe('5')
    expect(
      projectPublicPriceLine({ ...price, dimension: 'seat_month', conditions: {} }, input)
        .categoryId,
    ).toBe('ai_seats')
  })
  it('다른 원천 유형·조직 근거·음수·지원하지 않는 자산구매를 거부한다', () => {
    expect(() => projectPublicPriceLine(price, { ...input, quantity: '-1' })).toThrow()
    expect(() =>
      projectPublicPriceLine(price, {
        ...input,
        evidence: { ...evidence, dataType: 'public_benchmark' },
      }),
    ).toThrow()
    expect(() =>
      projectPublicPriceLine(
        { ...price, scope: { kind: 'organization', organizationId: id(1) } },
        input,
      ),
    ).toThrow()
    expect(() => projectPublicPriceLine({ ...price, dimension: 'purchase' }, input)).toThrow()
  })
  it('효력 이전·종료 이후 기간은 부분금액을 보존하며 시간조건 미확인으로 둔다', () => {
    for (const p of [
      { ...price, effectiveFrom: '2099-01-01' },
      { ...price, effectiveUntil: '2020-01-01', effectiveFrom: '2019-01-01' },
    ]) {
      expect(projectPublicPriceLine(p, input).originalAmount).toMatchObject({
        status: 'unknown',
        reasonCode: 'PRICE_PERIOD_OUTSIDE_EFFECTIVITY',
      })
    }
  })
})
