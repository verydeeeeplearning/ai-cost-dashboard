import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScrollRegion } from '@/presentation/components/scroll-region'

/** jsdom은 배치를 계산하지 않으므로, 영역의 내용 폭과 표시 폭을 정한다. */
function mockWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ScrollRegion', () => {
  it('내용이 영역보다 넓고 영역 안에 초점을 받을 요소가 없으면, 영역 이름을 두고 키보드 초점 순서에 추가한다', () => {
    // Arrange
    mockWidths(900, 390)

    // Act
    render(
      <ScrollRegion label="업무별 실험 효과">
        <table>
          <tbody>
            <tr>
              <td>값</td>
            </tr>
          </tbody>
        </table>
      </ScrollRegion>,
    )

    // Assert
    expect(screen.getByRole('region', { name: '업무별 실험 효과' })).toHaveAttribute(
      'tabindex',
      '0',
    )
  })

  it('영역 안에 초점을 받을 요소가 있으면 그 요소로 스크롤할 수 있으므로 영역을 초점 순서에 추가하지 않는다', () => {
    // Arrange
    mockWidths(900, 390)

    // Act
    const { container } = render(
      <ScrollRegion label="모델 목록">
        <button type="button">Alpha</button>
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
  })

  it('내용이 영역 안에 들어가면 영역을 초점 순서에 추가하지 않는다', () => {
    // Arrange
    mockWidths(390, 390)

    // Act
    const { container } = render(
      <ScrollRegion label="기간별 비용" className="scroll">
        <p>표</p>
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
    expect(container.firstElementChild).toHaveClass('scroll')
  })
})
