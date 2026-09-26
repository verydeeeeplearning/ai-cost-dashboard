import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DashboardRow, Panel } from '@/presentation/components/dashboard-grid'

describe('DashboardRow', () => {
  it('열 비율을 격자 열 정의로 바꾸고, 배치 점검 대상 행으로 표시한다', () => {
    // Arrange
    render(
      <DashboardRow columns={[7, 5]}>
        <p>왼쪽</p>
        <p>오른쪽</p>
      </DashboardRow>,
    )

    // Act
    const row = screen.getByText('왼쪽').parentElement

    // Assert
    expect(row).toHaveAttribute('data-layout-row')
    expect(row?.style.getPropertyValue('--row-columns')).toBe('minmax(0, 7fr) minmax(0, 5fr)')
    expect(row?.children).toHaveLength(2)
  })
})

describe('Panel', () => {
  it('제목이 있으면 제목으로 이름을 붙인 영역으로 표시한다', () => {
    // Arrange
    render(
      <Panel labelledBy="panel-title">
        <h3 id="panel-title">기간별 예상 비용</h3>
      </Panel>,
    )

    // Act
    const region = screen.getByRole('region', { name: '기간별 예상 비용' })

    // Assert
    expect(region.tagName).toBe('SECTION')
  })

  it('제목이 없으면 이름 없는 묶음으로 표시해 영역 목록을 늘리지 않는다', () => {
    // Arrange
    render(
      <Panel>
        <p>결론</p>
      </Panel>,
    )

    // Act
    const panel = screen.getByText('결론').parentElement

    // Assert
    expect(panel?.tagName).toBe('DIV')
    expect(screen.queryByRole('region')).toBeNull()
  })
})
