import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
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
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareScenario } from '../../../support/hardware-options'
import { formatMagnitude, formatMoney } from '@/presentation/view-models/format'
import { recommendedBasisOf } from '@/presentation/view-models/summary-basis'

function services(): SummaryServices {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
    candidates: new FakeSelfHostCandidateRepository(),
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
  await screen.findByRole('region', { name: '추천 조합' })
  return { onStateChange }
}

const headline = () =>
  within(screen.getByRole('region', { name: '결론' })).getByRole('heading', { level: 3 })
    .textContent

/** 추천 조합 패널에서 시나리오의 선택을 추천 조합으로 바꾸는 버튼이다. */
const applyRecommendedButton = () =>
  within(screen.getByRole('region', { name: '추천 조합' })).getByRole('button', {
    name: '추천 조합으로 바꾸기',
  })

/** 핵심 지표의 필요 예산 칸이다. */
const budgetTile = () =>
  within(screen.getByRole('region', { name: '핵심 지표' })).getByRole('group', {
    name: '필요 예산',
  })

/** 선택 조합 누적 비용의 표시 금액이다. 누적 비용을 산정하지 못하면 시험을 중단한다. */
function selectedTotalOf(selected: DecisionSummaryDto): string {
  if (selected.budget.cumulative.status !== 'calculated') throw new Error('선택 조합 미산정')
  return formatMoney(selected.budget.cumulative.value)
}

describe('DecisionSummaryScreen', () => {
  it('탭 없이 결론, 추천 조합, 절감 기회, 비교 조건, 전환 조건을 한 화면에 표시한다', async () => {
    // Act
    const { onStateChange } = await renderScreen()

    // Assert
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(headline()).toMatch(/^추천 조합의 /)
    const recommended = screen.getByRole('region', { name: '추천 조합' })
    expect(recommended).toHaveTextContent('$13.7K')
    expect(recommended).toHaveTextContent('선택 조합보다 $21.8K 절감')
    expect(within(recommended).getByRole('list', { name: '바뀌는 업무' })).toHaveTextContent(
      '업무 analysis: GPU 임대 → API api-balanced',
    )
    const opportunities = screen.getByRole('list', { name: '절감 기회' })
    expect(within(opportunities).getAllByRole('listitem')[0]).toHaveTextContent(
      '추천 조합 전체 적용$21.8K 절감',
    )
    expect(within(opportunities).getAllByRole('listitem')[1]).toHaveTextContent(
      '업무 analysis: GPU 임대 → API api-balanced$16.4K 절감',
    )
    expect(screen.getByRole('list', { name: '추천 조합의 비교 조건' })).toBeInTheDocument()
    expect(screen.getByText('결론이 달라지는 조건')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '검토 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(onStateChange).toHaveBeenLastCalledWith({ viewMode: 'review' })
  })

  it('선택 조합 기준으로 보면, 결론 판에 추천 조합과의 관계를 한 줄로 표시하고, 결론과 필요 예산이 선택 조합 기준임을 밝힌다', async () => {
    // Arrange
    await renderScreen()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '선택 조합' }))

    // Assert
    expect(screen.getByRole('region', { name: /^결론$/ })).toHaveTextContent(
      '추천 조합을 적용하면 $13.7K로, 선택 조합보다 $21.8K 낮다. 위 결론과 필요 예산은 선택 조합 기준이다.',
    )
  })

  it('하드웨어 대안이 있으면, 결론이 달라지는 조건 카드에 하드웨어 대안별 충족 여부와 측정 처리량을 표시한다', async () => {
    // Act
    await renderScreen({ scenario: hardwareScenario() })

    // Assert
    const card = screen.getByRole('region', { name: '결론이 달라지는 조건' })
    const list = within(card).getByRole('list', { name: '하드웨어 대안별 전환 조건' })
    const [item] = within(list).getAllByRole('listitem')
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    expect(item).toHaveTextContent('NeoCloud GPU · B200')
    expect(item).toHaveTextContent('측정 곡선의 처리량은 GPU당 월 2.68B 토큰(근사값)이다.')
  })

  it('추천 조합 패널의 추천 조합으로 바꾸기 버튼은 시나리오의 선택을 추천 조합으로 바꾼다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    await renderScreen({ onScenarioChange })

    // Act
    await userEvent.click(applyRecommendedButton())

    // Assert
    expect(onScenarioChange).toHaveBeenCalledWith(
      syntheticScenario({
        selection: { chat: 'api-balanced', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
    )
  })

  it('추천 조합을 적용하면 바꾸기 전 금액과 함께 변경을 알리고, 이전 선택으로 되돌릴 수 있다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onScenarioChange = vi.fn()
    await renderScreen({ onScenarioChange })

    // Act
    await user.click(applyRecommendedButton())

    // Assert
    expect(screen.getByTestId('selection-applied')).toHaveTextContent(
      /아직 저장하지 않았다\. 바꾸기 전 누적 비용은 \S+이다/,
    )
    await user.click(screen.getByRole('button', { name: '이전 선택으로 되돌리기' }))
    expect(onScenarioChange).toHaveBeenLastCalledWith(syntheticScenario())
  })

  it('예산 입력을 열면 입력 칸으로 초점을 옮긴다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen({ onScenarioChange: vi.fn() })

    // Act
    await user.click(screen.getByRole('button', { name: '예산 입력' }))

    // Assert
    expect(screen.getByLabelText('누적 예산(USD)')).toHaveFocus()
  })

  it('추천 조합의 변경이 1개이면, 같은 변경의 절감 기회 행만 표시하고, 전체 적용 행을 중복해 표시하지 않는다', async () => {
    // Arrange: chat을 이미 API api-balanced로 선택했으므로, 추천 조합은 analysis 1개만 바꾼다.
    await renderScreen({
      onScenarioChange: vi.fn(),
      scenario: syntheticScenario({
        selection: { chat: 'api-balanced', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
    })

    // Assert
    const opportunities = screen.getByRole('list', { name: '절감 기회' })
    expect(within(opportunities).queryByText('추천 조합 전체 적용')).not.toBeInTheDocument()
    expect(
      within(opportunities).getAllByRole('button', {
        name: '적용: 업무 analysis API api-balanced로 변경',
      }),
    ).toHaveLength(1)
  })

  it('절감 기회의 적용 버튼은 해당 업무의 선택만 바꾼다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    await renderScreen({ onScenarioChange })

    // Act
    await userEvent.click(screen.getByRole('button', { name: '적용: 업무 chat GPU 임대로 변경' }))

    // Assert
    expect(onScenarioChange).toHaveBeenCalledWith(
      syntheticScenario({
        selection: { chat: 'gpu-rental', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
    )
  })

  it('발표 보기는 근거 영역을 숨기고, 검토 보기로 되돌리면 다시 표시한다', async () => {
    // Arrange
    const { onStateChange } = await renderScreen()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.queryByRole('list', { name: '추천 조합의 비교 조건' })).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '확인이 필요한 가정' })).not.toBeInTheDocument()
    expect(onStateChange).toHaveBeenLastCalledWith({ viewMode: 'presentation' })
    await userEvent.click(screen.getByRole('button', { name: '검토 보기' }))
    expect(screen.getByRole('list', { name: '추천 조합의 비교 조건' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '확인이 필요한 가정' })).toBeInTheDocument()
  })

  it('가정 변경 링크로 업무별 조합 화면을 연다', async () => {
    // Act
    await renderScreen({ editHref: '/mix?s=abc' })

    // Assert
    expect(screen.getByRole('link', { name: '가정 변경' })).toHaveAttribute('href', '/mix?s=abc')
  })

  it('처음 계산에서 입력 오류가 있으면 오류 항목을 알리고, 기본 시나리오로 다시 시작할 수 있게 한다', async () => {
    // Arrange
    const onStartWithDefault = vi.fn()
    const failing: SummaryServices = {
      ...services(),
      composeDecisionSummary: async () => ({
        ok: false,
        error: {
          code: 'INVALID_SCENARIO',
          message: '시나리오 입력이 규칙을 벗어났다.',
          issues: [
            {
              path: 'workloads.chat.users.Y1',
              code: 'EXCEEDS_EMPLOYEES',
              message: '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
            },
          ],
        },
      }),
    }
    render(
      <DecisionSummaryScreen
        scenario={syntheticScenario()}
        services={failing}
        onStartWithDefault={onStartWithDefault}
      />,
    )
    const alert = await screen.findByRole('alert')

    // Act
    await userEvent.click(within(alert).getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(within(alert).getByRole('listitem')).toHaveTextContent(
      '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
    )
    expect(onStartWithDefault).toHaveBeenCalledOnce()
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

  it('처음 계산에서 유스케이스가 예외를 던지면 계산 중 상태에 남지 않고 새로 고침을 안내한다', async () => {
    // Arrange
    const failing: SummaryServices = {
      ...services(),
      composeDecisionSummary: () => Promise.reject(new Error('결함')),
    }

    // Act
    render(<DecisionSummaryScreen scenario={syntheticScenario()} services={failing} />)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '요약을 계산할 수 없다(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    expect(screen.queryByText('의사결정 요약을 계산하는 중이다.')).not.toBeInTheDocument()
  })

  it('계산한 뒤 다시 계산하지 못하면 이전 결과와 함께 실패를 알리고, 다시 계산하면 알림을 지운다', async () => {
    // Arrange
    const working = services()
    let broken = false
    const flaky: SummaryServices = {
      ...working,
      composeDecisionSummary: (input) =>
        broken ? Promise.reject(new Error('결함')) : working.composeDecisionSummary(input),
    }
    const view = render(<DecisionSummaryScreen scenario={syntheticScenario()} services={flaky} />)
    await screen.findByRole('region', { name: '추천 조합' })
    broken = true

    // Act
    view.rerender(
      <DecisionSummaryScreen
        scenario={syntheticScenario({ displayCurrency: 'KRW' })}
        services={flaky}
      />,
    )

    // Assert
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('요약을 계산할 수 없다(UNEXPECTED_ERROR)')
    expect(alert).toHaveTextContent('다시 계산하지 못해 이전 입력 기준 결과를 표시한다.')
    expect(screen.getByRole('region', { name: '추천 조합' })).toBeInTheDocument()

    // Act
    broken = false
    view.rerender(<DecisionSummaryScreen scenario={syntheticScenario()} services={flaky} />)

    // Assert
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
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
    expect(
      within(periods).getByRole('columnheader', { name: '직원 1인당 월 비용' }),
    ).toBeInTheDocument()
    expect(
      within(periods).getByRole('columnheader', { name: '요청 1건당 비용' }),
    ).toBeInTheDocument()
    expect(within(periods).getAllByRole('row')[1]).toHaveTextContent('$0.38')
  })

  it('기준안 대비 카드와 기간별 비용 표에서 합계의 근거 보기를 연다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '기준안 대비 차이 근거 보기' }))

    // Assert
    const difference = screen.getByRole('dialog', { name: '기준안 대비 차이 근거' })
    expect(difference).toHaveTextContent('차이 = 추천 조합 누적 금액 − 기준안 누적 금액')
    await user.click(within(difference).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(screen.getByRole('button', { name: '추천 조합 기간별 비용 근거 보기' }))

    // Assert
    expect(
      within(screen.getByRole('dialog', { name: '추천 조합 합계 근거' })).getAllByText(
        '1년차 · API api-balanced',
      ),
    ).not.toHaveLength(0)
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

  it('가정에 따른 누적 비용 범위는 결론 패널에 반복하지 않고, 핵심 지표의 필요 예산 칸에 표시한다', async () => {
    // Act
    await renderScreen()

    // Assert
    const conclusion = screen.getByRole('region', { name: '결론' })
    expect(conclusion).not.toHaveTextContent(/가정을 바꾸면 누적 비용은/)
    const budget = budgetTile()
    expect(budget).toHaveTextContent(/가정 범위 \S+~\S+/)
    expect(budget).toHaveTextContent(/범위를 가장 크게 바꾸는 가정: .+/)
  })

  it('발표 보기는 결론 아래에 가격 검증 상태와 가정 범위를 함께 표시한다', async () => {
    // Arrange
    await renderScreen()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    const caveat = screen.getByTestId('presentation-caveat')
    expect(caveat).toHaveTextContent(/검증 전|가격 확인/)
    expect(screen.getByTestId('presentation-range')).toHaveTextContent(/가정 범위 \S+~\S+/)
  })

  it('제목 탐색이 단계를 건너뛰지 않도록, 결론·대안·근거 영역마다 2단계 제목을 둔다', async () => {
    // Act
    await renderScreen()

    // Assert
    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)
    expect(headings).toEqual(['결론과 확인 조건', '개선 대안', '기간별 비용과 가정'])
  })

  it('결론 판과 조건 판을 첫 행에, 핵심 지표를 그 아래에, 추천 조합을 다음에 표시한다', async () => {
    // Act
    await renderScreen()

    // Assert
    const conclusion = screen.getByTestId('decision-conclusion')
    const conditions = screen.getByTestId('decision-conditions')
    const kpis = screen.getByTestId('decision-kpis')
    const recommended = screen.getByRole('region', { name: '추천 조합' })
    expect(within(conclusion).getByRole('heading', { level: 3 })).toHaveTextContent(/^추천 조합의 /)
    expect(
      within(conditions).getByRole('list', { name: '추천 조합의 비교 조건' }),
    ).toBeInTheDocument()
    expect(within(conditions).getByText('결론이 달라지는 조건')).toBeInTheDocument()
    expect(kpis).toBe(screen.getByRole('region', { name: '핵심 지표' }))
    const following = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(following(conclusion, conditions)).toBe(true)
    expect(following(conditions, kpis)).toBe(true)
    expect(following(kpis, recommended)).toBe(true)
  })
  it('예산을 입력하면 예산을 포함한 시나리오로 바꾼다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onScenarioChange = vi.fn()
    await renderScreen({ onScenarioChange })

    // Act
    await user.click(screen.getByRole('button', { name: '예산 입력' }))
    await user.type(screen.getByLabelText('누적 예산(USD)'), '40000')
    await user.click(screen.getByRole('button', { name: '적용' }))

    // Assert
    expect(onScenarioChange).toHaveBeenCalledWith({
      ...syntheticScenario(),
      budget: { mode: 'total', currency: 'USD', total: '40000' },
    })
    expect(screen.queryByLabelText('누적 예산(USD)')).not.toBeInTheDocument()
  })

  it('기간별 예산이 있으면 표에 예산 열을 두고, 예산 변경에서 예산을 지우면 예산 없는 시나리오로 바꾼다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onScenarioChange = vi.fn()
    const budget = {
      mode: 'periods',
      currency: 'USD',
      periods: { Y1: '15000', Y2: '20000' },
    } as const
    await renderScreen({ scenario: syntheticScenario({ budget }), onScenarioChange })
    const table = screen.getByRole('table', { name: '기간별 예상 비용' })

    // Act
    await user.click(screen.getByRole('button', { name: '예산 변경' }))
    const field = screen.getByLabelText('1년차 예산(USD)')
    await user.click(screen.getByRole('button', { name: '예산 삭제' }))

    // Assert
    expect(within(table).getByRole('columnheader', { name: '예산' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: '예산 대비' })).toBeInTheDocument()
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('$15K')
    expect(within(table).getByTitle('$20,000')).toHaveTextContent('$20K')
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent('-$10.9K')
    expect(field).toHaveValue('15000')
    expect(onScenarioChange).toHaveBeenCalledWith(syntheticScenario())
    expect(onScenarioChange.mock.calls[0]?.[0]).not.toHaveProperty('budget')
  })

  it('직원 1인당 월 비용의 근거 보기에서 산식과 기간별 단위 비용을 확인한다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '직원 1인당 월 비용 근거 보기' }))

    // Assert
    const dialog = screen.getByRole('dialog', { name: '직원 1인당 월 비용 근거' })
    expect(dialog).toHaveTextContent('직원 1인당 월 비용 = 비용 ÷ 직원·월')
    expect(dialog).toHaveTextContent('직원·월')
    expect(within(dialog).getByText('1년차')).toBeInTheDocument()
    expect(within(dialog).getByText('2년차')).toBeInTheDocument()
  })

  it('기간별 비용 차트의 막대에서 그 기간의 근거를 연다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '1년차 추천 조합 비용 근거 보기' }))

    // Assert
    const dialog = screen.getByRole('dialog', { name: '1년차 추천 조합 비용 근거' })
    expect(within(dialog).getAllByText('1년차 · API api-balanced')).not.toHaveLength(0)
    expect(within(dialog).queryByText(/^2년차/)).not.toBeInTheDocument()
  })
})

describe('DecisionSummaryScreen 첫 방문 안내', () => {
  it('예시 조직 조건이면 예시 조직 표지, 내 조건으로 계산하는 3단계 안내, 용어 설명을 표시한다', async () => {
    // Act
    await renderScreen({ editHref: '/mix?s=abc' })

    // Assert
    const notice = screen.getByRole('region', { name: '예시 조직 안내' })
    expect(notice).toHaveTextContent('예시 조직 기준')
    const steps = within(notice).getByRole('list', { name: '내 조건으로 계산하는 3단계' })
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '기간별 직원 수를 입력한다.',
      '업무별 참여율과 요청량을 조직에 맞게 바꾼다.',
      '업무마다 필요한 품질 등급(Basic, Balanced, Flagship)을 고른다.',
    ])
    expect(
      within(notice).getByRole('link', { name: '업무별 조합에서 내 조건 입력' }),
    ).toHaveAttribute('href', '/mix?s=abc')
    expect(within(notice).getByRole('button', { name: 'Closed API' })).toBeInTheDocument()
  })

  it('직원 수를 바꾼 조직 조건이면 예시 조직 안내를 표시하지 않는다', async () => {
    // Act
    await renderScreen({
      scenario: syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1500' },
          { periodId: 'Y2', employees: '2000' },
        ],
      }),
    })

    // Assert
    expect(screen.queryByRole('region', { name: '예시 조직 안내' })).not.toBeInTheDocument()
  })
})

describe('DecisionSummaryScreen 발표 보기', () => {
  it('승인 대상, 필요 예산과 범위, 확정 전 조건의 3구역을 표시하고, 기준안 대비 차이는 예상 비용 차이로 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Act
    await user.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    const slide = screen.getByRole('region', { name: '발표 요약' })
    expect(within(slide).getByRole('heading', { level: 2 })).toHaveTextContent(/\S/)
    expect(within(slide).getByText('필요 예산')).toBeInTheDocument()
    expect(within(slide).queryByText(/^절감액/)).not.toBeInTheDocument()
    expect(within(slide).getByText('기준안 대비 예상 비용 차이')).toBeInTheDocument()
    // 추천 조합 기준이면 승인 대상이 아니라 미확정 추천 조합으로 표시한다.
    const targets = within(slide).getByRole('list', { name: '추천 조합(미확정)' })
    expect(within(targets).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(targets).toHaveTextContent(/: /)
    const conditions = within(slide).getByRole('list', { name: '결론이 달라지는 조건' })
    expect(within(conditions).getAllByRole('listitem').length).toBeLessThanOrEqual(4)
    expect(screen.queryByRole('region', { name: '추천 조합' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '핵심 지표' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '전체 화면' })).toBeInTheDocument()
  })

  it('전체 화면 버튼은 발표 요약을 전체 화면으로 연다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()
    await user.click(screen.getByRole('button', { name: '발표 보기' }))
    const slide = screen.getByRole('region', { name: '발표 요약' })
    const requestFullscreen = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(slide, 'requestFullscreen', { value: requestFullscreen })

    // Act
    await user.click(screen.getByRole('button', { name: '전체 화면' }))

    // Assert
    expect(requestFullscreen).toHaveBeenCalledOnce()
  })
})

/** 선택 조합의 요약과 추천 조합 기준의 계산 입력이다. 시험의 기대 금액을 같은 유스케이스로 계산한다. */
async function selectedAndBasis(scenario = syntheticScenario()) {
  const selected = await services().composeDecisionSummary(scenario)
  if (!selected.ok) throw new Error('선택 조합 요약을 계산하지 못했다.')
  const basis = recommendedBasisOf(scenario, selected.value.recommendedMix)
  if (basis === undefined) throw new Error('시험 시나리오에 더 저렴한 추천 조합이 없다.')
  return { selected: selected.value, basis }
}

describe('DecisionSummaryScreen 추천 조합 기준', () => {
  it('추천 조합이 더 저렴하면, 결론과 필요 예산을 추천 조합의 계산 결과로 표시한다', async () => {
    // Arrange
    const { selected } = await selectedAndBasis()
    const recommendedTotal = formatMoney(selected.recommendedMix!.total)

    // Act
    await renderScreen()

    // Assert
    expect(await screen.findByText(/^추천 조합의 /)).toBeInTheDocument()
    expect(headline()).toContain(recommendedTotal)
    expect(screen.getByRole('region', { name: '핵심 지표' })).toHaveTextContent(recommendedTotal)
  })

  it('기준 안내는 현재 선택 조합의 누적 비용과 추천 조합과의 차이를 표시한다', async () => {
    // Arrange
    const { selected, basis } = await selectedAndBasis()

    // Act
    await renderScreen()

    // Assert
    const notice = await screen.findByTestId('summary-basis')
    expect(notice).toHaveTextContent('추천 조합 기준으로 표시한다')
    if (selected.budget.cumulative.status !== 'calculated') throw new Error('선택 조합 미산정')
    expect(notice).toHaveTextContent(formatMoney(selected.budget.cumulative.value))
    expect(notice).toHaveTextContent(formatMagnitude(basis.difference))
  })

  it('도구 줄에는 표시 기준 분할 버튼만 두고, 시나리오를 바꾸는 버튼은 추천 조합 패널에 1개만 둔다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onScenarioChange = vi.fn()
    const { basis } = await selectedAndBasis()
    await renderScreen({ onScenarioChange })
    const toggle = await screen.findByRole('group', { name: '표시 기준' })

    // Assert
    expect(within(toggle).getByRole('button', { name: '추천 조합' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(screen.getByTestId('summary-basis')).queryAllByRole('button')).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: '추천 조합으로 바꾸기' })).toHaveLength(1)

    // Act
    await user.click(applyRecommendedButton())

    // Assert
    expect(onScenarioChange).toHaveBeenCalledWith(basis.scenario)
    await user.click(screen.getByRole('button', { name: '이전 선택으로 되돌리기' }))
    expect(onScenarioChange).toHaveBeenLastCalledWith(syntheticScenario())
  })

  it('선택 조합 기준으로 보기를 선택하면 선택 조합의 결론으로 바꾸고, 다시 추천 조합 기준으로 돌아갈 수 있다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()
    await screen.findByText(/^추천 조합의 /)

    // Act
    await user.click(screen.getByRole('button', { name: '선택 조합' }))

    // Assert
    expect(headline()).toMatch(/^업무별로 선택한 배포 방식 조합의 /)
    expect(screen.getByTestId('summary-basis')).toHaveTextContent(
      '현재 선택 조합 기준으로 표시한다',
    )
    await user.click(screen.getByRole('button', { name: '추천 조합' }))
    expect(headline()).toMatch(/^추천 조합의 /)
  })

  it('선택 조합이 추천 조합과 같으면 기준 안내 없이 선택 조합 기준으로 표시한다', async () => {
    // Arrange
    const { basis } = await selectedAndBasis()

    // Act
    await renderScreen({ scenario: basis.scenario })

    // Assert
    expect(headline()).toMatch(/^업무별로 선택한 배포 방식 조합의 /)
    expect(screen.getByTestId('summary-basis')).toBeEmptyDOMElement()
    expect(screen.queryByRole('group', { name: '표시 기준' })).not.toBeInTheDocument()
    expect(screen.queryByText('추천 조합 기준 · 미확정')).not.toBeInTheDocument()
  })

  it('추천 조합을 계산하지 못하면 오류 없이 선택 조합 기준으로 표시한다', async () => {
    // Arrange
    const real = services()
    let calls = 0
    const failingRecommended: SummaryServices = {
      ...real,
      composeDecisionSummary: (input) =>
        ++calls === 1 ? real.composeDecisionSummary(input) : Promise.reject(new Error('결함')),
    }

    // Act
    await renderScreen({ services: failingRecommended })

    // Assert
    expect(headline()).toMatch(/^업무별로 선택한 배포 방식 조합의 /)
    expect(screen.getByTestId('summary-basis')).toBeEmptyDOMElement()
    expect(screen.queryByRole('group', { name: '표시 기준' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('선택 조합 기준을 고른 뒤 추천 조합으로 바꾸고 되돌리면, 표시 기준도 선택 조합으로 되돌린다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen({ onScenarioChange: vi.fn() })
    const toggle = await screen.findByRole('group', { name: '표시 기준' })
    await user.click(within(toggle).getByRole('button', { name: '선택 조합' }))

    // Act
    await user.click(applyRecommendedButton())
    await user.click(screen.getByRole('button', { name: '이전 선택으로 되돌리기' }))

    // Assert
    expect(within(toggle).getByRole('button', { name: '선택 조합' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('선택 조합 기준으로 발표 보기를 열면 승인 기준 금액을 따로 표시하지 않고, 업무별 목록을 승인 대상으로 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { selected } = await selectedAndBasis()
    await renderScreen()
    await user.click(
      within(await screen.findByRole('group', { name: '표시 기준' })).getByRole('button', {
        name: '선택 조합',
      }),
    )

    // Act
    await user.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.queryByTestId('presentation-approval')).not.toBeInTheDocument()
    expect(screen.queryByTestId('presentation-basis')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: '승인 대상' })).toBeInTheDocument()
    expect(screen.getByTestId('presentation-caveat')).toHaveTextContent(selected.record.runId)
  })

  it('발표 보기는 추천 조합 기준이라는 사실과 현재 선택 조합의 누적 비용을 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()
    await screen.findByText(/^추천 조합의 /)

    // Act
    await user.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.getByTestId('presentation-basis')).toHaveTextContent('추천 조합 기준')
    expect(screen.getByText(/^추천 조합 누적 비용\(/)).toBeInTheDocument()
    expect(screen.queryByText(/^선택 조합 누적 비용\(/)).not.toBeInTheDocument()
  })

  it('가정 표의 변화 폭 설명은 추천 조합 기준이면 추천 조합 누적 금액을 주어로 사용한다', async () => {
    // Act
    await renderScreen()

    // Assert
    const table = screen.getByRole('region', { name: '확인이 필요한 가정' })
    expect(table).toHaveTextContent('다시 계산한 추천 조합 누적 금액 중')
    expect(table).not.toHaveTextContent('다시 계산한 선택 조합 누적 금액 중')
  })
})

describe('DecisionSummaryScreen 계산 기준 표시', () => {
  it('추천 조합 기준이면 필요 예산 칸에 계산 기준과 미확정 상태를 표시하고, 선택 조합 기준이면 표시하지 않는다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen()

    // Assert
    expect(budgetTile()).toHaveTextContent('추천 조합 기준 · 미확정')

    // Act
    await user.click(screen.getByRole('button', { name: '선택 조합' }))

    // Assert
    expect(budgetTile()).not.toHaveTextContent('미확정')
  })

  it('기준 안내는 보고서·승인 기준인 현재 선택 조합의 누적 비용을 밝힌다', async () => {
    // Arrange
    const { selected } = await selectedAndBasis()

    // Act
    await renderScreen()

    // Assert
    expect(await screen.findByTestId('summary-basis')).toHaveTextContent(
      `보고서·승인 기준인 현재 선택 조합은 ${selectedTotalOf(selected)}로`,
    )
  })

  it('발표 보기는 승인 기준 금액을 함께 표시하고, 기준을 바꾸는 버튼을 표시하지 않는다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderScreen({ onScenarioChange: vi.fn() })
    await screen.findByText(/^추천 조합의 /)

    // Act
    await user.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.getByTestId('presentation-basis')).toHaveTextContent('승인 기준인 현재 선택 조합')
    const { selected } = await selectedAndBasis()
    const approval = screen.getByTestId('presentation-approval')
    expect(approval).toHaveTextContent('승인 기준(현재 선택 조합)')
    expect(approval).toHaveTextContent(selectedTotalOf(selected))
    expect(screen.getByRole('list', { name: '추천 조합(미확정)' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: '승인 대상' })).not.toBeInTheDocument()
    // 실행 ID는 승인 기준(현재 선택 조합)의 ID를 표시하고, 가정 범위는 추천 조합의 필요 예산 아래, 승인 기준 앞에 둔다.
    expect(screen.getByTestId('presentation-caveat')).toHaveTextContent(selected.record.runId)
    expect(
      screen.getByTestId('presentation-range').compareDocumentPosition(approval) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.queryByRole('group', { name: '표시 기준' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '선택 조합' })).not.toBeInTheDocument()
  })

  it('비교 조건은 확인이 필요한 항목을 먼저 표시하고, 통과한 항목은 한 줄로 묶는다', async () => {
    // Act
    await renderScreen()

    // Assert
    const list = screen.getByRole('list', { name: '추천 조합의 비교 조건' })
    const items = within(list).getAllByRole('listitem')
    const passed = items.filter((item) => item.getAttribute('data-state') === 'ok')
    expect(passed).toHaveLength(1)
    expect(passed[0]).toHaveTextContent(/^통과 \d+개/)
    expect(items.at(-1)).toBe(passed[0])
  })
})
