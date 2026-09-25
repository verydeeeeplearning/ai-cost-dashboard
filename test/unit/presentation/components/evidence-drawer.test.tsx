import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EvidenceDrawer } from '@/presentation/components/evidence-drawer'
import { syntheticScenario } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'

async function renderDrawer(scenario = syntheticScenario()) {
  const { view, overview } = await mixFixture(scenario)
  const cell = view.cells.find(
    (item) => item.workloadId === 'analysis' && item.optionId === 'gpu-rental',
  )
  const onClose = vi.fn()
  render(
    <EvidenceDrawer
      title="업무 analysis · GPU 임대 금액 근거"
      sections={(cell?.periods ?? []).map((period) => ({
        heading: overview.periods.find((item) => item.periodId === period.periodId)?.label ?? '',
        cost: period.cost,
        evidence: period.evidence,
      }))}
      record={view.record}
      onClose={onClose}
    />,
  )
  return { onClose, view }
}

describe('EvidenceDrawer', () => {
  it('금액을 계산한 산식을 계산 순서대로 보여준다', async () => {
    // Act
    await renderDrawer()

    // Assert
    const dialog = screen.getByRole('dialog', { name: '업무 analysis · GPU 임대 금액 근거' })
    const [firstPeriod] = within(dialog).getAllByRole('region')
    expect(
      within(firstPeriod as HTMLElement)
        .getAllByRole('heading', { level: 4 })
        .map((item) => item.textContent),
    ).toEqual(['업무 토큰 수요', '필요 GPU 수', 'GPU 임대 비용', '공유 비용 배분'])
    expect(dialog).toHaveTextContent('GPU 수 = 올림(월 토큰 × 여유율 ÷ GPU당 월 처리량)')
  })

  it('입력값을 단위, 원본 셀 위치와 함께 보여준다', async () => {
    // Act
    await renderDrawer()

    // Assert
    const [firstPeriod] = screen.getAllByRole('region')
    const table = within(firstPeriod as HTMLElement).getAllByRole('table')[0] as HTMLElement
    const employees = within(table).getByRole('row', { name: /직원 수/ })
    expect(employees).toHaveTextContent('1,000명')
    expect(employees).toHaveTextContent('Sheet!E1')
    expect(within(table).getByRole('row', { name: /참여율/ })).toHaveTextContent('20%')
  })

  it('사용자가 바꾼 입력값은 사용자 입력으로 표시한다', async () => {
    // Act
    await renderDrawer(
      syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1200' },
          { periodId: 'Y2', employees: '2000' },
        ],
      }),
    )

    // Assert
    const [firstPeriod] = screen.getAllByRole('region')
    const table = within(firstPeriod as HTMLElement).getAllByRole('table')[0] as HTMLElement
    expect(within(table).getByRole('row', { name: /직원 수/ })).toHaveTextContent('사용자 입력')
  })

  it('계산 가정과 계산 실행 기록을 보여준다', async () => {
    // Act
    const { view } = await renderDrawer()

    // Assert
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('단가 조건: 1년 예약')
    expect(dialog).toHaveTextContent(`계산 실행 ${view.record.runId}`)
  })

  it('열리면 닫기 버튼에 초점을 두고 Esc 키나 닫기 버튼으로 닫는다', async () => {
    // Arrange
    const { onClose } = await renderDrawer()
    const close = screen.getByRole('button', { name: '닫기' })

    // Act
    await userEvent.keyboard('{Escape}')
    await userEvent.click(close)

    // Assert
    expect(close).toHaveFocus()
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
