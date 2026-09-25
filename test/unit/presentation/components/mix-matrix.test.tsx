import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MixMatrix } from '@/presentation/components/mix-matrix'
import { syntheticRelease, syntheticScenario, withWorkload } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function renderMatrix(fixture?: Awaited<ReturnType<typeof mixFixture>>) {
  const { overview, view } = fixture ?? (await mixFixture())
  const onSelect = vi.fn()
  const onShowEvidence = vi.fn()
  render(
    <MixMatrix
      workloads={overview.workloads}
      options={overview.options}
      cells={view.cells}
      comparability={view.comparability}
      onSelect={onSelect}
      onShowEvidence={onShowEvidence}
    />,
  )
  return { onSelect, onShowEvidence }
}

/** 칸 선택 버튼이다. 이름은 '업무 · 배포 방식: 금액' 형식이다. */
const cellButton = (label: string) =>
  screen.getByRole('button', {
    name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`),
  })

describe('MixMatrix', () => {
  it('업무를 행으로, 배포 방식을 열로 배치한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const table = screen.getByRole('table', { name: '업무별 배포 방식 조합' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      '업무와 조건',
      expect.stringContaining('API api-basic'),
      expect.stringContaining('API api-balanced'),
      expect.stringContaining('API api-flagship'),
      expect.stringContaining('GPU 임대'),
      expect.stringContaining('GPU 인스턴스'),
    ])
    expect(within(table).getAllByRole('rowheader')).toHaveLength(3)
  })

  it('조건을 충족하지 않는 칸은 사유를 표시하고 선택할 수 없다', async () => {
    // Arrange
    const { onSelect } = await renderMatrix()
    const blocked = cellButton('업무 agent · GPU 임대')

    // Act
    await userEvent.click(blocked)

    // Assert
    expect(blocked).toBeDisabled()
    expect(blocked).toHaveTextContent('조건 불충족')
    expect(blocked).toHaveTextContent('모델 등급 부족(Balanced)')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('선택한 칸은 aria-pressed로 표시하고 기준안 칸에는 기준안 표시를 붙인다', async () => {
    // Act
    await renderMatrix()

    // Assert
    expect(cellButton('업무 analysis · GPU 임대')).toHaveAttribute('aria-pressed', 'true')
    const baseline = cellButton('업무 analysis · API api-balanced')
    expect(baseline).toHaveAttribute('aria-pressed', 'false')
    expect(baseline).toHaveTextContent('기준안')
  })

  it('칸을 누르거나 키보드로 선택하면 업무와 배포 방식을 전달한다', async () => {
    // Arrange
    const { onSelect } = await renderMatrix()
    const user = userEvent.setup()

    // Act
    await user.click(cellButton('업무 analysis · API api-balanced'))
    cellButton('업무 chat · GPU 임대').focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')

    // Assert
    expect(onSelect.mock.calls).toEqual([
      ['analysis', 'api-balanced'],
      ['chat', 'gpu-rental'],
      ['chat', 'gpu-rental'],
    ])
  })

  it('칸에는 누적 금액과 그 칸을 선택했을 때의 합계 변화를 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const cell = cellButton('업무 chat · GPU 임대')
    expect(cell).toHaveTextContent('$14K')
    expect(cell).toHaveTextContent('선택 시 -$10.8K')
    expect(cell).toHaveTextContent('공유 비용 배분값')
  })

  it('단가가 없는 칸은 $0이 아니라 미산정으로 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const cell = cellButton('업무 analysis · GPU 인스턴스')
    expect(cell).toHaveTextContent('미산정')
    expect(cell).not.toHaveTextContent('$0')
  })

  it('근거 버튼은 칸의 업무와 배포 방식을 전달한다', async () => {
    // Arrange
    const { onShowEvidence } = await renderMatrix()

    // Act
    await userEvent.click(
      screen.getByRole('button', { name: '업무 chat · API api-basic 금액 근거 보기' }),
    )

    // Assert
    expect(onShowEvidence).toHaveBeenCalledWith('chat', 'api-basic')
  })

  it('품질 조건을 설정하지 않은 업무는 조건 미설정으로 표시한다', async () => {
    // Act
    await renderMatrix(
      await mixFixture(withWorkload(syntheticScenario(), 'chat', { requiredTier: null })),
    )

    // Assert
    expect(screen.getByRole('rowheader', { name: /업무 chat/ })).toHaveTextContent(
      '품질 조건 미설정',
    )
  })

  it('비용 포함 범위가 좁은 대안의 칸에는 누락 요소를 경고로 표시한다', async () => {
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
    await renderMatrix(await mixFixture(syntheticScenario(), release))

    // Assert
    expect(cellButton('업무 chat · API api-basic')).toHaveTextContent('인력비 미포함')
    expect(cellButton('업무 chat · GPU 임대')).not.toHaveTextContent('미포함')
  })
})
