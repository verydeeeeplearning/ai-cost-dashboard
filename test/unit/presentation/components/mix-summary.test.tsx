import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MixSummary } from '@/presentation/components/mix-summary'
import { syntheticRelease, syntheticScenario } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function renderSummary(fixture?: Awaited<ReturnType<typeof mixFixture>>) {
  const { overview, view } = fixture ?? (await mixFixture())
  render(
    <MixSummary
      view={view}
      options={overview.options}
      workloads={overview.workloads}
      periods={overview.periods}
    />,
  )
  return view
}

describe('MixSummary', () => {
  it('선택 조합의 누적 금액, 기준안 대비 차이와 증감률, 기준안 금액을 표시한다', async () => {
    // Act
    await renderSummary()

    // Assert
    expect(screen.getByTestId('selected-total')).toHaveTextContent('$35.5K')
    expect(screen.getByTestId('baseline-delta')).toHaveTextContent('+$16.4K')
    expect(screen.getByTestId('baseline-delta')).toHaveTextContent('기준안보다 86.2% 높음')
    expect(screen.getByTestId('baseline-total')).toHaveTextContent('$19.1K')
    expect(screen.getByText('선택 조합 1년차~2년차 누적')).toBeInTheDocument()
  })

  it('기간별 선택 조합과 기준안의 금액을 표로 보여준다', async () => {
    // Act
    await renderSummary()

    // Assert
    const table = screen.getByRole('table', { name: '기간별 비용' })
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
    expect(rows).toEqual(['1년차$14.8K$6.36K', '2년차$20.8K$12.7K'])
  })

  it('선택한 배포 방식별 누적 금액과 담당 업무를 보여준다', async () => {
    // Act
    await renderSummary()

    // Assert
    const list = screen.getByRole('list', { name: '배포 방식별 비용 구성' })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'API api-basic업무 chat$10.8K',
      'API api-flagship업무 agent$7.2K',
      'GPU 임대업무 analysis$17.5K',
    ])
  })

  it('비교 조건이 같으면 일치 상태를 표시한다', async () => {
    // Act
    await renderSummary()

    // Assert
    expect(screen.getByRole('status', { name: '비교 조건 점검' })).toHaveTextContent(
      '비교 조건 일치',
    )
  })

  it('비용 포함 범위가 다르면 대안과 누락 요소를 경고로 표시한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('100') }],
            }
          : option,
      ),
    })

    // Act
    await renderSummary(await mixFixture(syntheticScenario(), release))

    // Assert
    const check = screen.getByRole('status', { name: '비교 조건 점검' })
    expect(check).toHaveTextContent('비교 조건이 다르다')
    expect(check).toHaveTextContent('API api-basic: 인력비 미포함')
  })

  it('선택 조합이 미산정이면 합계와 차이를 $0이 아니라 미산정으로 표시한다', async () => {
    // Act
    await renderSummary(
      await mixFixture(
        syntheticScenario({
          selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
        }),
      ),
    )

    // Assert
    expect(screen.getByTestId('selected-total')).toHaveTextContent('미산정')
    expect(screen.getByTestId('selected-total')).not.toHaveTextContent('$0')
    expect(screen.getByTestId('baseline-delta')).toHaveTextContent('미산정')
  })

  it('기준정보 버전, 가격 기준, 검증 상태, 계산 실행 ID를 표시한다', async () => {
    // Act
    const view = await renderSummary()

    // Assert
    expect(screen.getByText(new RegExp(`계산 실행 ${view.record.runId}`))).toBeInTheDocument()
    expect(screen.getByText(/합성 기준정보 · 가격 기준 2026-06 · 검증 전/)).toBeInTheDocument()
  })

  it('합계 옆의 근거 버튼을 누르면 어떤 합계의 근거인지 알린다', async () => {
    // Arrange
    const { overview, view } = await mixFixture()
    const onShowEvidence = vi.fn()
    render(
      <MixSummary
        view={view}
        options={overview.options}
        workloads={overview.workloads}
        periods={overview.periods}
        onShowEvidence={onShowEvidence}
      />,
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: '선택 조합 합계 근거 보기' }))
    await userEvent.click(screen.getByRole('button', { name: '기준안 대비 차이 근거 보기' }))
    await userEvent.click(screen.getByRole('button', { name: '기준안 합계 근거 보기' }))

    // Assert
    expect(onShowEvidence.mock.calls).toEqual([['selected'], ['difference'], ['baseline']])
  })
})
