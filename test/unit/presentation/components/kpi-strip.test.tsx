import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import { KpiStrip } from '@/presentation/components/kpi-strip'
import { syntheticScenario } from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'

async function renderStrip(
  summary?: DecisionSummaryDto,
  props: Partial<Parameters<typeof KpiStrip>[0]> = {},
) {
  const resolved = summary ?? (await summaryFixture()).summary
  const onShowEvidence = vi.fn()
  const onEditBudget = vi.fn()
  render(
    <KpiStrip
      summary={resolved}
      rangeLabel="1년차~2년차"
      baselineName="지정한 기준안"
      onShowEvidence={onShowEvidence}
      onEditBudget={onEditBudget}
      {...props}
    />,
  )
  return { onShowEvidence, onEditBudget }
}

const strip = () => screen.getByRole('region', { name: '핵심 지표' })
const tile = (name: string) => within(strip()).getByRole('group', { name })

describe('KpiStrip', () => {
  it('필요 예산, 기준안 대비, 직원 1인당 월 비용, 요청 1건당 비용, 예산 대비 지표를 표시한다', async () => {
    // Arrange
    const { summary } = await summaryFixture(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Act
    await renderStrip(summary)

    // Assert
    expect(within(strip()).getAllByRole('group')).toHaveLength(5)
    expect(tile('필요 예산')).toHaveTextContent('$35.5K')
    expect(tile('필요 예산')).toHaveTextContent('1년차~2년차 누적')
    expect(tile('직원 1인당 월 비용')).toHaveTextContent('$0.987')
    expect(tile('직원 1인당 월 비용')).toHaveTextContent('1년차~2년차 평균, 기간 직원 수 기준')
    expect(tile('요청 1건당 비용')).toHaveTextContent('$0.00809')
    expect(tile('예산 대비')).toHaveTextContent('-$4.48K')
    expect(tile('예산 대비')).toHaveTextContent('예산 $40K보다 11.2% 낮음')
  })

  it('필요 예산 카드에 확인이 필요한 가정의 누적 금액 범위를 함께 표시한다', async () => {
    // Arrange
    const { summary } = await summaryFixture()
    const outcome = (amount: string) => ({
      total: { status: 'calculated' as const, value: { amount, currency: 'USD' } },
      preferred: 'selection' as const,
    })
    const withRange: DecisionSummaryDto = {
      ...summary,
      assumptions: [
        {
          assumptionId: 'headcount',
          label: '직원 수',
          note: '',
          low: outcome('890000'),
          base: outcome('1744731.74'),
          high: outcome('8370000'),
          swing: { status: 'calculated', value: { amount: '7480000', currency: 'USD' } },
          changesDecision: false,
        },
      ],
    }

    // Act
    await renderStrip(withRange)

    // Assert
    expect(tile('필요 예산')).toHaveTextContent('가정 범위 $890K~$8.37M')
  })

  it('필요 예산 카드에 가정 범위를 막대로 표시하고, 범위를 가장 크게 바꾸는 가정을 적는다', async () => {
    // Arrange
    const { summary } = await summaryFixture()
    const outcome = (amount: string) => ({
      total: { status: 'calculated' as const, value: { amount, currency: 'USD' } },
      preferred: 'selection' as const,
    })
    const withRange: DecisionSummaryDto = {
      ...summary,
      assumptions: [
        {
          assumptionId: 'headcount',
          label: '직원 수',
          note: '',
          low: outcome('890000'),
          base: outcome('1744731.74'),
          high: outcome('2620000'),
          swing: { status: 'calculated', value: { amount: '1730000', currency: 'USD' } },
          changesDecision: false,
        },
        {
          assumptionId: 'tokens',
          label: '에이전트 업무의 요청당 토큰',
          note: '',
          low: outcome('1740000'),
          base: outcome('1744731.74'),
          high: outcome('8370000'),
          swing: { status: 'calculated', value: { amount: '6630000', currency: 'USD' } },
          changesDecision: false,
        },
      ],
    }

    // Act
    await renderStrip(withRange)

    // Assert
    expect(within(tile('필요 예산')).getByTestId('budget-range')).toBeInTheDocument()
    expect(tile('필요 예산')).toHaveTextContent(
      '범위를 가장 크게 바꾸는 가정: 에이전트 업무의 요청당 토큰',
    )
  })

  it('가정 범위를 계산할 수 없으면 필요 예산 카드에 범위를 표시하지 않는다', async () => {
    // Arrange
    const { summary } = await summaryFixture()

    // Act
    await renderStrip({ ...summary, assumptions: [] })

    // Assert
    expect(tile('필요 예산')).not.toHaveTextContent('가정 범위')
  })

  it('카드 제목에 기준안 이름을 표시하고, 기준안보다 낮으면, 부호 대신 절감 문구와 절감 색을 사용한다', async () => {
    // Arrange
    const { summary } = await summaryFixture()
    const reduced: DecisionSummaryDto = {
      ...summary,
      savings: {
        ...summary.savings,
        difference: { status: 'calculated', value: { amount: '-12100000', currency: 'USD' } },
      },
    }

    // Act
    await renderStrip(reduced, { baselineName: 'Closed API 전면 사용' })

    // Assert
    const card = tile('Closed API 전면 사용 대비')
    expect(card).toHaveTextContent('$12.1M 절감')
    expect(card).not.toHaveTextContent('-$')
    expect(card).toHaveAttribute('data-tone', 'lower')
  })

  it('기준안보다 높으면, 증가 문구와 경고 색을 사용한다', async () => {
    // Act
    await renderStrip()

    // Assert
    const card = tile('지정한 기준안 대비')
    expect(card).toHaveTextContent('$16.4K 증가')
    expect(card).not.toHaveTextContent('+$')
    expect(card).toHaveAttribute('data-tone', 'higher')
  })

  it('미산정 지표를 0으로 표시하지 않는다', async () => {
    // Arrange
    const { summary } = await summaryFixture(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Act
    await renderStrip(summary)

    // Assert
    for (const name of ['필요 예산', '직원 1인당 월 비용', '요청 1건당 비용']) {
      expect(tile(name)).toHaveTextContent('미산정')
      expect(tile(name)).not.toHaveTextContent('$0')
    }
  })

  it('예산 대비 차이율을 산정하지 못하면 예산과 사유를 나란히 표시하고 문장으로 잇지 않는다', async () => {
    // Arrange: GPU 단가가 없는 대안을 골라 필요 예산을 산정하지 못한다.
    const { summary } = await summaryFixture(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
        budget: { mode: 'total', currency: 'USD', total: '40000' },
      }),
    )

    // Act
    await renderStrip(summary)

    // Assert
    expect(tile('예산 대비')).toHaveTextContent(/예산 \$40K · \S/)
    expect(tile('예산 대비')).not.toHaveTextContent('보다')
  })

  it('예산이 없으면 예산 입력 버튼을 표시하고, 누르면 예산 입력을 연다', async () => {
    // Arrange
    const { onEditBudget } = await renderStrip()

    // Act
    await userEvent.click(within(tile('예산 대비')).getByRole('button', { name: '예산 입력' }))

    // Assert
    expect(tile('예산 대비')).toHaveTextContent('예산 미입력')
    expect(onEditBudget).toHaveBeenCalledOnce()
  })

  it.each<[string, string]>([
    ['선택 조합 합계 근거 보기', 'selected'],
    ['기준안 대비 차이 근거 보기', 'difference'],
    ['기준안 합계 근거 보기', 'baseline'],
    ['직원 1인당 월 비용 근거 보기', 'perUser'],
    ['요청 1건당 비용 근거 보기', 'perRequest'],
  ])('지표의 근거 버튼을 누르면 해당 근거를 연다: %s', async (name, target) => {
    // Arrange
    const { onShowEvidence } = await renderStrip()

    // Act
    await userEvent.click(screen.getByRole('button', { name }))

    // Assert
    expect(onShowEvidence).toHaveBeenCalledWith(target)
  })

  it('근거 보기를 지정하지 않으면 근거 버튼을 두지 않는다', async () => {
    // Act
    await renderStrip(undefined, { onShowEvidence: undefined })

    // Assert
    expect(within(strip()).queryAllByRole('button', { name: /근거 보기$/ })).toHaveLength(0)
  })

  it('한 지표에 근거 버튼이 둘이면 보이는 표기로 구분하고, 표기는 버튼 이름에 포함한다', async () => {
    // Act
    await renderStrip()

    // Assert
    const buttons = within(tile('지정한 기준안 대비')).getAllByRole('button')
    const texts = buttons.map((button) => button.textContent ?? '')
    expect(new Set(texts).size).toBe(buttons.length)
    for (const button of buttons) {
      expect(button.getAttribute('aria-label')).toContain(button.textContent)
    }
  })
})
