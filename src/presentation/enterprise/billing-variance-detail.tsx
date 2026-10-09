import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import { billingFactorLabels } from '@/application/enterprise/dtos/demo-billing-counterfactual'
import { ScreenNotice, ScreenTable, formatScreenAmount } from './screen-primitives'

/** 동일 서버 결과의 기여·잔차를 표시한다. 차이 분해나 원인 금액을 브라우저에서 계산하지 않는다. */
export function BillingVarianceDetail({
  variance,
  currency,
}: {
  readonly variance: BillingScopeComparisonDto['variance']
  readonly currency: string
}) {
  if (variance.status !== 'calculated') return null
  const amount = (value: string) => formatScreenAmount(value) + ' ' + currency
  return (
    <section aria-label="고정 반사실 차이 상세">
      <p data-testid="billing-variance-baseline">
        계획 재현 조정{' '}
        {variance.baselineAdjustment === null ? '재현 미확인' : amount(variance.baselineAdjustment)}
      </p>
      <p>선택 청구 범위 비용 차이 {amount(variance.totalDelta)}</p>
      <ScreenTable label="고정 반사실 7단계 기여값" headings={['고정 요인 순서', '서버 기여값']}>
        {variance.factorOrder.map((factor) => {
          const contribution = variance.contributions.find((value) => value.factor === factor)
          const missing = variance.unknownFactors.includes(factor) || !contribution
          return (
            <tr key={factor}>
              <th scope="row">{billingFactorLabels[factor]}</th>
              <td>{missing ? '미산정 · 유효 고정 실행 미입수' : amount(contribution.amount)}</td>
            </tr>
          )
        })}
      </ScreenTable>
      <p data-testid="billing-variance-known">
        서버 확인 기여 합계 {amount(variance.knownContribution)}
      </p>
      <p data-testid="billing-variance-residual">원인 미배정 잔차 {amount(variance.residual)}</p>
      <ScreenNotice title="고정 실행의 비용 차이">
        인과 효과 미확인 · 미선택 요인과 잔차에 원인 금액을 임의 배정하지 않습니다. 실현 절감 주장
        불가입니다.
      </ScreenNotice>
    </section>
  )
}
