import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import {
  DecisionSummaryScreen,
  type SummaryServices,
} from '@/presentation/components/decision-summary-screen'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'

function services(): SummaryServices {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  }
  const calculate = new CalculateScenario(dependencies)
  const compose = new ComposeDecisionSummary(dependencies)
  const mix = new BuildDeploymentMix(dependencies)
  return {
    calculateScenario: (input) => calculate.execute(input),
    composeDecisionSummary: (input) => compose.execute(input),
    buildDeploymentMix: (input) => mix.execute(input),
  }
}

async function renderScreen(overrides: Partial<Parameters<typeof DecisionSummaryScreen>[0]> = {}) {
  const onStateChange = vi.fn()
  render(
    <DecisionSummaryScreen
      scenario={syntheticScenario()}
      services={services()}
      onStateChange={onStateChange}
      {...overrides}
    />,
  )
  await screen.findByRole('tablist', { name: '결정 질문' })
  return { onStateChange }
}

const headline = () => screen.getByRole('tabpanel').querySelector('h3')?.textContent

describe('DecisionSummaryScreen', () => {
  it('기본으로 배포 방식 선택 질문의 결론을 검토 보기로 표시한다', async () => {
    // Act
    await renderScreen()

    // Assert
    expect(screen.getByRole('tab', { name: '배포 방식 선택' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(headline()).toContain('업무별로 선택한 배포 방식 조합')
    expect(screen.getByRole('button', { name: '검토 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('질문 탭을 누르거나 화살표 키로 옮기면 해당 질문의 결론을 표시한다', async () => {
    // Arrange
    const { onStateChange } = await renderScreen()
    const user = userEvent.setup()

    // Act
    await user.click(screen.getByRole('tab', { name: '필요 예산' }))
    const budget = headline()
    await user.keyboard('{ArrowRight}{ArrowRight}')

    // Assert
    expect(budget).toBe('선택 조합의 1년차~2년차 누적 예상 비용은 $35.5K이다.')
    expect(screen.getByRole('tab', { name: '비용 절감 기회' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: '비용 절감 기회' })).toHaveFocus()
    expect(headline()).toContain('비용 절감 기회가 없다')
    expect(onStateChange).toHaveBeenLastCalledWith({ viewMode: 'review', questionType: 'savings' })
  })

  it('발표 보기는 근거 영역을 숨기고, 검토 보기로 되돌리면 다시 표시한다', async () => {
    // Arrange
    const { onStateChange } = await renderScreen()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.queryByRole('list', { name: '결론 표시 조건 점검' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: '확인이 필요한 가정' })).not.toBeInTheDocument()
    expect(onStateChange).toHaveBeenLastCalledWith({
      viewMode: 'presentation',
      questionType: 'deployment_mix',
    })
    await userEvent.click(screen.getByRole('button', { name: '검토 보기' }))
    expect(screen.getByRole('list', { name: '결론 표시 조건 점검' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '확인이 필요한 가정' })).toBeInTheDocument()
  })

  it('가정 변경 링크로 업무별 조합 화면을 연다', async () => {
    // Act
    await renderScreen({ editHref: '/mix?s=abc' })

    // Assert
    expect(screen.getByRole('link', { name: '가정 변경' })).toHaveAttribute('href', '/mix?s=abc')
  })

  it('계산할 수 없으면 오류를 알린다', async () => {
    // Arrange
    const failing: SummaryServices = {
      ...services(),
      composeDecisionSummary: async () => ({
        ok: false,
        error: { code: 'INVALID_SCENARIO', message: '입력 오류', issues: [] },
      }),
    }

    // Act
    render(<DecisionSummaryScreen scenario={syntheticScenario()} services={failing} />)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('INVALID_SCENARIO')
  })

  it('확인할 가정, 전환 조건, 기간별 비용을 함께 보여준다', async () => {
    // Act
    await renderScreen()

    // Assert
    expect(screen.getByRole('region', { name: '결론이 달라지는 조건' })).toHaveTextContent(
      '자체 운영 전환 조건 없음',
    )
    const periods = screen.getByRole('table', { name: '기간별 예상 비용' })
    expect(within(periods).getAllByRole('row')).toHaveLength(3)
  })

  it('기준안 대비 카드와 기간별 비용 표에서 합계의 근거 보기를 연다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '기준안 대비 차이 근거 보기' }))

    // Assert
    const difference = screen.getByRole('dialog', { name: '기준안 대비 차이 근거' })
    expect(difference).toHaveTextContent('차이 = 선택 조합 누적 금액 − 기준안 누적 금액')
    await user.click(within(difference).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(screen.getByRole('button', { name: '기간별 비용 근거 보기' }))

    // Assert
    expect(
      within(screen.getByRole('dialog', { name: '선택 조합 합계 근거' })).getByText(
        '1년차 · GPU 임대',
      ),
    ).toBeInTheDocument()
  })

  it('발표 보기에서는 합계 근거 버튼을 숨긴다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.queryByRole('button', { name: /근거 보기$/ })).not.toBeInTheDocument()
  })
})
