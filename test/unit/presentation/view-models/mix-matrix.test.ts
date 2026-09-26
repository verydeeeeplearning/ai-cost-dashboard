import { describe, expect, it } from 'vitest'
import type { MixCellDto } from '@/application/dtos/mix-view'
import { matrixColumns, modelSummary } from '@/presentation/view-models/mix-matrix'
import { mixFixture } from '../../../support/presentation'

describe('modelSummary', () => {
  it('모델이 하나면 이름을 그대로 표시한다', () => {
    // Act
    const summary = modelSummary('Claude Haiku 4.5')

    // Assert
    expect(summary).toEqual({ text: 'Claude Haiku 4.5', full: 'Claude Haiku 4.5' })
  })

  it('모델이 여럿이면 첫 모델과 나머지 개수를 표시하고 전체 목록을 함께 반환한다', () => {
    // Act
    const summary = modelSummary('Llama 3.1 8B, Nemotron 3 Nano,  Mistral Small 4 ,')

    // Assert
    expect(summary).toEqual({
      text: 'Llama 3.1 8B 외 2개',
      full: 'Llama 3.1 8B, Nemotron 3 Nano, Mistral Small 4',
    })
  })
})

describe('matrixColumns', () => {
  async function fixture(change: (cell: MixCellDto) => MixCellDto = (cell) => cell) {
    const { overview, view } = await mixFixture()
    return { options: overview.options, cells: view.cells.map(change) }
  }

  const ids = (options: readonly { readonly optionId: string }[]) =>
    options.map((option) => option.optionId)

  it('우위 대안만 표시하지 않으면 모든 대안을 기준정보 순서대로 표시한다', async () => {
    // Arrange
    const { options, cells } = await fixture((cell) => ({ ...cell, shownWhenDominantOnly: false }))

    // Act
    const columns = matrixColumns(options, cells, false)

    // Assert
    expect(ids(columns.visible)).toEqual([
      'api-basic',
      'api-balanced',
      'api-flagship',
      'gpu-rental',
      'gpu-instance',
    ])
    expect(columns.hiddenDominated).toEqual([])
    expect(columns.hiddenBlocked).toEqual([])
  })

  it('조건을 충족하는 모든 칸이 우위를 잃은 대안은 숨기고 숨긴 대안을 반환한다', async () => {
    // Arrange
    const { options, cells } = await fixture((cell) =>
      cell.optionId === 'gpu-instance' ? { ...cell, shownWhenDominantOnly: false } : cell,
    )

    // Act
    const columns = matrixColumns(options, cells, true)

    // Assert
    expect(ids(columns.visible)).not.toContain('gpu-instance')
    expect(ids(columns.hiddenDominated)).toEqual(['gpu-instance'])
    expect(columns.hiddenBlocked).toEqual([])
  })

  it('조건을 충족하는 업무가 없는 대안은 숨기고 따로 반환한다', async () => {
    // Arrange
    const { options, cells } = await fixture((cell) =>
      cell.optionId === 'api-flagship'
        ? { ...cell, eligible: false, shownWhenDominantOnly: false }
        : cell,
    )

    // Act
    const columns = matrixColumns(options, cells, true)

    // Assert
    expect(ids(columns.visible)).toEqual([
      'api-basic',
      'api-balanced',
      'gpu-rental',
      'gpu-instance',
    ])
    expect(columns.hiddenDominated).toEqual([])
    expect(ids(columns.hiddenBlocked)).toEqual(['api-flagship'])
  })

  it('표시하는 칸이 하나라도 있는 대안은 표시한다', async () => {
    // Arrange
    const { options, cells } = await fixture((cell) =>
      cell.optionId === 'gpu-instance' && cell.workloadId !== 'chat'
        ? { ...cell, shownWhenDominantOnly: false }
        : cell,
    )

    // Act
    const columns = matrixColumns(options, cells, true)

    // Assert
    expect(ids(columns.visible)).toContain('gpu-instance')
  })
})
