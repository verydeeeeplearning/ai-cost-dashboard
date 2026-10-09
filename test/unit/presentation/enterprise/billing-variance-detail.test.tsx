import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import { BillingVarianceDetail } from '@/presentation/enterprise/billing-variance-detail'
const factorOrder = [
  'scope',
  'demand',
  'model_mix',
  'price',
  'operations',
  'fx',
  'tax_credits',
] as const
const value: BillingScopeComparisonDto['variance'] = {
  status: 'calculated',
  totalDelta: '15',
  baselineAdjustment: '0',
  baselineReproduced: true,
  contributions: [
    { factor: 'scope', amount: '20' },
    { factor: 'demand', amount: '-12' },
    { factor: 'model_mix', amount: '5.4' },
    { factor: 'price', amount: '1.6' },
  ],
  unknownFactors: ['operations', 'fx', 'tax_credits'],
  knownContribution: '15',
  residual: '0',
  residualMeaning: 'unattributed',
  causalEffect: null,
  factorOrder,
}
describe('서버 반사실 기여와 잔차 표시', () => {
  it('20−12+5.4+1.6의 서버 결과를 고정7단계 순서로 표시하고 미산정 뒤 요인을 0으로 만들지 않는다', () => {
    render(<BillingVarianceDetail variance={value} currency="USD" />)
    const table = screen.getByRole('table', { name: '고정 반사실 7단계 기여값' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      '범위',
      '수요',
      '모델 구성',
      '가격',
      '운영',
      '환율',
      '세금·크레딧',
    ])
    expect(rows[1]).toHaveTextContent('-12 USD')
    expect(rows[2]).toHaveTextContent('5.4 USD')
    expect(rows[4]).toHaveTextContent('미산정')
    expect(rows[4]).not.toHaveTextContent('0 USD')
    expect(screen.getByTestId('billing-variance-known')).toHaveTextContent('15 USD')
    expect(screen.getByTestId('billing-variance-residual')).toHaveTextContent('0 USD')
    expect(screen.getByText(/인과 효과 미확인/)).toBeInTheDocument()
  })
  it('재현 실패와 양의 잔차를 미입수로 표시하며 인과·절감 금액을 추가 계산하지 않는다', () => {
    render(
      <BillingVarianceDetail
        variance={{
          ...value,
          baselineAdjustment: null,
          baselineReproduced: false,
          knownContribution: '8',
          residual: '7',
        }}
        currency="USD"
      />,
    )
    expect(screen.getByTestId('billing-variance-baseline')).toHaveTextContent('재현 미확인')
    expect(screen.getByTestId('billing-variance-residual')).toHaveTextContent('7 USD')
    expect(screen.getByText(/원인 미배정/)).toBeInTheDocument()
  })
  it('현재 접근 또는 입력이 제한된 unknown에서는 이전 기여 금액을 남기지 않는다', () => {
    const { rerender } = render(<BillingVarianceDetail variance={value} currency="USD" />)
    rerender(
      <BillingVarianceDetail
        variance={{ status: 'unknown', reasonCode: 'COUNTERFACTUAL_INPUT_UNAVAILABLE' }}
        currency="USD"
      />,
    )
    expect(
      screen.queryByRole('table', { name: '고정 반사실 7단계 기여값' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByTestId('billing-variance-known')).not.toBeInTheDocument()
  })
})
