import { describe, expect, it } from 'vitest'
import {
  billingCounterfactualTransitionMatches as matches,
  type BillingCounterfactualLineState as Line,
} from '@/domain/enterprise/billing-counterfactual'

const line = (
  key = 'model-a',
  quantity = '5',
  changes: Record<string, string> = {},
  category = 'model_api',
  chargeType = 'charge',
): Line => ({
  key,
  category,
  chargeType,
  hasRate: true,
  quantity: { value: quantity, unit: 'request' },
  fields: {
    category,
    chargeType,
    quantity,
    originalAmount: quantity,
    rate: '1',
    currency: 'USD',
    unit: 'request',
    inclusion: 'included',
    ...changes,
  },
})
describe('반사실 요인의 입력 격리와 보존식', () => {
  it('수요는 같은 단가·단위에서 수량만 바꾸고 단가 동시 변경을 거부한다', () => {
    expect(matches('demand', [line()], [line('model-a', '6')])).toBe(true)
    expect(matches('demand', [line()], [line('model-a', '6', { rate: '2' })])).toBe(false)
    expect(matches('demand', [line()], [line('model-a', '6', { unit: 'token' })])).toBe(false)
  })
  it('모델 조합은 모델별 수량을 바꾸되 단위별 총수요를 보존한다', () => {
    const base = [line('model-a', '5'), line('model-b', '5')]
    expect(matches('model_mix', base, [line('model-a', '4'), line('model-b', '6')])).toBe(true)
    expect(matches('model_mix', base, [line('model-a', '4'), line('model-b', '5')])).toBe(false)
    expect(
      matches(
        'model_mix',
        [line('labor', '5', {}, 'personnel')],
        [line('labor', '4', {}, 'personnel')],
      ),
    ).toBe(false)
  })
  it('운영 변화는 인건비 수량을 대상으로 하며 모델 수요 변경을 운영 성과로 인정하지 않는다', () => {
    expect(
      matches(
        'operations',
        [line('labor', '5', {}, 'personnel')],
        [line('labor', '4', {}, 'personnel')],
      ),
    ).toBe(true)
    expect(matches('operations', [line()], [line('model-a', '4')])).toBe(false)
  })
  it('가격은 수량과 통화를 고정하며 근거 없는 고정금액 변경을 거부한다', () => {
    expect(
      matches('price', [line()], [line('model-a', '5', { rate: '2', originalAmount: '10' })]),
    ).toBe(true)
    expect(matches('price', [line()], [line('model-a', '6', { rate: '2' })])).toBe(false)
    expect(matches('price', [line()], [line('model-a', '5', { originalAmount: '10' })])).toBe(false)
    expect(matches('price', [line()], [line('model-a', '5', { rate: '2', currency: 'KRW' })])).toBe(
      false,
    )
  })
  it('범위는 포함 관계·행 선택을 바꾸되 이미 선택한 행의 가격 변경을 허용하지 않는다', () => {
    expect(matches('scope', [line()], [line(), line('model-b')])).toBe(true)
    expect(matches('scope', [line()], [line('model-a', '5', { inclusion: 'excluded' })])).toBe(true)
    expect(matches('scope', [line()], [line('model-a', '5', { rate: '2' })])).toBe(false)
  })
  it('환율은 원통화 원금과 환산 통화 의미를 보존한다', () => {
    expect(
      matches('fx', [line('model-a', '5', { fx: '1300' })], [line('model-a', '5', { fx: '1400' })]),
    ).toBe(true)
    expect(
      matches('fx', [line()], [line('model-a', '5', { fx: '1400', originalAmount: '10' })]),
    ).toBe(false)
  })
  it('세금·크레딧은 해당 구성요소만 바꾸고 기본 charge 원금은 보존한다', () => {
    expect(
      matches('tax_credits', [line()], [line(), line('credit', '-3', {}, 'model_api', 'credit')]),
    ).toBe(true)
    expect(matches('tax_credits', [line()], [line('model-a', '5', { originalAmount: '6' })])).toBe(
      false,
    )
    expect(matches('tax_credits', [line()], [])).toBe(false)
  })
  it('행 identity 중복은 원 사건의 중복 집계가 되므로 거부한다', () => {
    expect(matches('scope', [line()], [line(), line()])).toBe(false)
  })
})
