'use client'
import type { DemoInvestmentPanelsDto } from '@/application/enterprise/dtos/demo-investment-panels'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
export function InvestmentExamples({
  dto,
  resource = false,
}: {
  readonly dto: DemoInvestmentPanelsDto
  readonly resource?: boolean
}) {
  return (
    <ScreenPanel title={resource ? '별도 배부 계산 예시' : '별도 선납·자본·할인 계산 예시'}>
      <ScreenNotice title="DEMO-FINANCE-r1 · 별도 합성 범위">
        2026년 연간 자본·선납과 2026~2028년 할인 예시입니다. PF-Q4·B-CASH의 합계에 더하지 않습니다.
        정책·기간·원천이 다른 예시이며 실제 계약·지급·환급이 아닙니다.
      </ScreenNotice>
      <ScreenTable label="별도 합성 경제성 결과" headings={['항목', '값', '해석']}>
        {resource ? (
          <>
            <tr>
              <th scope="row">원천 비용</th>
              <td>{amount(dto.allocation.total)}원</td>
              <td>배부 전 원천 유지</td>
            </tr>
            <tr>
              <th scope="row">60% / 30% 배부</th>
              <td>
                {amount(dto.allocation.first)}원 / {amount(dto.allocation.second)}원
              </td>
              <td>비용 책임 배부 · 현금 절감 아님</td>
            </tr>
            <tr>
              <th scope="row">미배분 10%</th>
              <td>{amount(dto.allocation.unallocated)}원</td>
              <td>없애지 않은 잔여 원천</td>
            </tr>
          </>
        ) : (
          <>
            <tr>
              <th scope="row">선납 월 원가</th>
              <td>{amount(dto.prepayment.monthly)}원</td>
              <td>2,400만 원 선납 · 12개월 균등 인식</td>
            </tr>
            <tr>
              <th scope="row">3개월 후 미사용</th>
              <td>{amount(dto.prepayment.unused)}원</td>
              <td>
                환급 불가 · 향후 지급 {amount(dto.prepayment.futurePayments)}원 · 환급{' '}
                {amount(dto.prepayment.refundable)}원
              </td>
            </tr>
            <tr>
              <th scope="row">구매 12개월 원가 / 현금</th>
              <td>
                {amount(dto.capital.purchaseCost)}원 / {amount(dto.capital.purchaseCash)}원
              </td>
              <td>구매 1,200만 · 36개월 · 잔존 240만 · 월운영 40만</td>
            </tr>
            <tr>
              <th scope="row">임대 12개월 원가</th>
              <td>{amount(dto.capital.leaseCost)}원</td>
              <td>월 임대 40만 + 운영 40만</td>
            </tr>
            <tr>
              <th scope="row">합성 할인율 10% NPV</th>
              <td>{amount(dto.discount.npv)}원</td>
              <td>-1,000만, 연말 +600만씩 · 명목 순현금 {amount(dto.discount.cashTotal)}원</td>
            </tr>
            <tr>
              <th scope="row">명목 회수 시점</th>
              <td>{dto.discount.paybackAt?.slice(0, 10) ?? '미확인'}</td>
              <td>2년 말 사건 · 월별 보간 없음</td>
            </tr>
          </>
        )}
      </ScreenTable>
    </ScreenPanel>
  )
}
