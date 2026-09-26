import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScrollRegion } from '@/presentation/components/scroll-region'

/** jsdom은 배치를 계산하지 않으므로, 영역의 내용 폭과 표시 폭을 정한다. */
function mockWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth)
}

/**
 * 요소의 오른쪽 끝 위치(px)를 태그 이름별로 정한다. 영역은 왼쪽 끝이 0이므로, 값이 영역의 표시 폭보다 크면 처음에는
 * 보이지 않는 넘치는 부분에 있는 요소다.
 */
function mockRightEdges(rights: Readonly<Record<string, number>>) {
  const original = Element.prototype.getBoundingClientRect
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const right = rights[this.tagName]
    return right === undefined ? original.call(this) : new DOMRect(right - 40, 0, 40, 20)
  })
}

/** 테스트에서 영역 크기 변화를 직접 알리는 ResizeObserver다. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this)
  }

  observe() {}

  unobserve() {}

  disconnect() {}

  resize() {
    this.callback([], this as unknown as ResizeObserver)
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  FakeResizeObserver.instances = []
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

  it('넘치는 부분의 초점 요소로 초점을 옮기면 내용의 오른쪽 끝까지 보이므로, 영역을 초점 순서에 추가하지 않는다', () => {
    // Arrange: 입력 칸이 처음 보이는 폭(390px) 밖의 마지막 열에 있다.
    mockWidths(900, 390)
    mockRightEdges({ INPUT: 900 })

    // Act
    const { container } = render(
      <ScrollRegion label="업무 조건">
        <input aria-label="참여율" />
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
  })

  it('넘치는 부분에 초점 요소가 있어도 그 오른쪽에 초점 요소가 없는 열이 남으면, Tab 이동만으로 그 열을 볼 수 없으므로 영역을 초점 순서에 추가한다', () => {
    // Arrange: 마지막 입력 칸의 오른쪽 끝은 820px이고, 그 오른쪽의 계산 열(820~900px)에는 초점 요소가 없다.
    // 예를 들어 1366×768의 조건 표는 입력 칸으로 초점을 옮겨도 13px만 스크롤해 월 토큰 수요 3열을 볼 수 없었다.
    mockWidths(900, 390)
    mockRightEdges({ INPUT: 820 })

    // Act
    render(
      <ScrollRegion label="업무 조건">
        <input aria-label="참여율" />
      </ScrollRegion>,
    )

    // Assert
    expect(screen.getByRole('region', { name: '업무 조건' })).toHaveAttribute('tabindex', '0')
  })

  it('초점 요소가 있는 표 칸의 오른쪽 끝을 Tab 이동으로 볼 수 있는 끝으로 보므로, 칸의 여백만 남으면 영역을 추가하지 않는다', () => {
    // Arrange: 마지막 열의 입력 칸은 오른쪽 끝이 880px이고, 칸은 여백을 포함해 900px까지다.
    mockWidths(900, 390)
    mockRightEdges({ INPUT: 880, TD: 900 })

    // Act
    const { container } = render(
      <ScrollRegion label="업무 조건">
        <table>
          <tbody>
            <tr>
              <td>
                <input aria-label="참여율" />
              </td>
            </tr>
          </tbody>
        </table>
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
  })

  it('초점을 받을 요소가 처음 보이는 부분에만 있으면 Tab 이동으로 넘치는 열을 볼 수 없으므로 영역을 초점 순서에 추가한다', () => {
    // Arrange: 첫 열의 버튼만 초점을 받는다. 예를 들어 행마다 근거 보기 버튼이 있는 표다.
    mockWidths(900, 390)
    mockRightEdges({ BUTTON: 180 })

    // Act
    render(
      <ScrollRegion label="업무별 실험 효과 표">
        <button type="button">근거 보기</button>
      </ScrollRegion>,
    )

    // Assert
    expect(screen.getByRole('region', { name: '업무별 실험 효과 표' })).toHaveAttribute(
      'tabindex',
      '0',
    )
  })

  it('영역 바깥의 표 칸은 Tab 이동으로 볼 수 있는 끝의 기준으로 사용하지 않는다', () => {
    // Arrange: 영역이 바깥 표의 칸 안에 있다. 바깥 칸의 오른쪽 끝(2000px)은 영역의 내용과 관계가 없다.
    mockWidths(900, 390)
    mockRightEdges({ INPUT: 820, TD: 2000 })

    // Act
    render(
      <table>
        <tbody>
          <tr>
            <td>
              <ScrollRegion label="업무 조건">
                <input aria-label="참여율" />
              </ScrollRegion>
            </td>
          </tr>
        </tbody>
      </table>,
    )

    // Assert
    expect(screen.getByRole('region', { name: '업무 조건' })).toHaveAttribute('tabindex', '0')
  })

  it('영역을 스크롤한 상태에서도 초점 요소의 위치를 스크롤하지 않은 상태의 내용 좌표로 바꿔 비교한다', () => {
    // Arrange: 영역을 300px 스크롤했으므로 화면 좌표 600px의 입력 칸은 내용 좌표 900px, 즉 내용의 오른쪽 끝에 있다.
    mockWidths(900, 390)
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(300)
    mockRightEdges({ INPUT: 600 })

    // Act
    const { container } = render(
      <ScrollRegion label="업무 조건">
        <input aria-label="참여율" />
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
  })

  it('영역의 왼쪽 테두리 폭을 빼고 내용 좌표로 비교한다', () => {
    // Arrange: 왼쪽 테두리가 2px이므로 화면 좌표 899px의 입력 칸은 내용 좌표 897px이고, 오른쪽 3px을 볼 수 없다.
    mockWidths(900, 390)
    vi.spyOn(Element.prototype, 'clientLeft', 'get').mockReturnValue(2)
    mockRightEdges({ INPUT: 899 })

    // Act
    render(
      <ScrollRegion label="업무 조건">
        <input aria-label="참여율" />
      </ScrollRegion>,
    )

    // Assert
    expect(screen.getByRole('region', { name: '업무 조건' })).toHaveAttribute('tabindex', '0')
  })

  it('소수점 위치의 반올림 차이(1px 이하)는 볼 수 없는 내용으로 보지 않는다', () => {
    // Arrange: 내용 폭은 정수(900px)로 반올림하지만, 요소의 위치는 소수점(899.5px)으로 측정한다.
    mockWidths(900, 390)
    mockRightEdges({ INPUT: 899.5 })

    // Act
    const { container } = render(
      <ScrollRegion label="업무 조건">
        <input aria-label="참여율" />
      </ScrollRegion>,
    )

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveAttribute('tabindex')
  })

  it.each([
    [
      '비활성 버튼',
      () => (
        <button type="button" disabled>
          근거 보기
        </button>
      ),
    ],
    [
      'inert 안의 버튼',
      () => (
        <div inert>
          <button type="button">근거 보기</button>
        </div>
      ),
    ],
    [
      'tabindex가 음수인 버튼',
      () => (
        <button type="button" tabIndex={-1}>
          근거 보기
        </button>
      ),
    ],
  ])(
    '%s은 Tab으로 초점을 받을 수 없으므로, 넘치는 부분에 있어도 영역을 초점 순서에 추가한다',
    (_name, content) => {
      // Arrange
      mockWidths(900, 390)
      mockRightEdges({ BUTTON: 900 })

      // Act
      render(<ScrollRegion label="업무 조건">{content()}</ScrollRegion>)

      // Assert
      expect(screen.getByRole('region', { name: '업무 조건' })).toHaveAttribute('tabindex', '0')
    },
  )

  describe('브라우저가 요소의 표시 여부를 확인할 수 있으면', () => {
    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'checkVisibility')
    })

    it('표시하지 않는 요소(visibility 속성 포함)는 볼 수 있는 끝의 기준으로 사용하지 않는다', () => {
      // Arrange: jsdom에는 checkVisibility가 없으므로, 버튼만 표시하지 않는 것으로 정한다.
      const checkVisibility = vi.fn(function (this: Element) {
        return this.tagName !== 'BUTTON'
      })
      Object.defineProperty(Element.prototype, 'checkVisibility', {
        configurable: true,
        value: checkVisibility,
      })
      mockWidths(900, 390)
      mockRightEdges({ INPUT: 600, BUTTON: 900 })

      // Act
      render(
        <ScrollRegion label="업무 조건">
          <input aria-label="참여율" />
          <button type="button">근거 보기</button>
        </ScrollRegion>,
      )

      // Assert
      expect(screen.getByRole('region', { name: '업무 조건' })).toHaveAttribute('tabindex', '0')
      expect(checkVisibility).toHaveBeenCalledWith(
        expect.objectContaining({ visibilityProperty: true }),
      )
    })
  })

  it('초점이 있는 영역은 내용이 영역 안에 들어가게 되어도 초점을 유지하고, 초점이 벗어난 뒤에 초점 순서에서 뺀다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    mockWidths(900, 390)
    render(
      <>
        <ScrollRegion label="기간별 비용">
          <p>표</p>
        </ScrollRegion>
        <button type="button">다음</button>
      </>,
    )
    const region = screen.getByRole('region', { name: '기간별 비용' })
    region.focus()

    // Act: 화면을 확대·축소하거나 기기를 회전해 내용이 영역 안에 들어간다.
    vi.restoreAllMocks()
    mockWidths(390, 900)
    act(() => FakeResizeObserver.instances.at(-1)?.resize())

    // Assert: 초점 순서에서 빼면 초점이 문서 본문으로 이동하므로, 초점이 있는 동안에는 유지한다.
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toHaveFocus()

    // Act
    act(() => screen.getByRole('button', { name: '다음' }).focus())

    // Assert
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(region).not.toHaveAttribute('tabindex')
  })

  it('창이나 탭을 바꿔 페이지가 초점을 잃어도, 초점이 남은 영역은 초점 순서에서 빼지 않는다', () => {
    // Arrange: 넘치던 영역에 초점을 둔 뒤 화면을 넓혀 내용이 영역 안에 들어간다.
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    mockWidths(900, 390)
    render(
      <ScrollRegion label="기간별 비용">
        <p>표</p>
      </ScrollRegion>,
    )
    const region = screen.getByRole('region', { name: '기간별 비용' })
    region.focus()
    vi.restoreAllMocks()
    mockWidths(390, 900)
    act(() => FakeResizeObserver.instances.at(-1)?.resize())

    // Act: 브라우저는 페이지가 초점을 잃을 때 초점 요소를 그대로 둔 채 focusout 이벤트를 보낸다.
    act(() => {
      region.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })

    // Assert: 페이지로 돌아오면 같은 영역에서 이어서 이동할 수 있어야 한다.
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toHaveFocus()
  })

  it('화면 폭이 바뀌어 영역의 폭이 바뀌면 다시 확인해 초점 순서에 추가하거나 뺀다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    mockWidths(390, 390)
    const { container } = render(
      <ScrollRegion label="기간별 비용">
        <p>표</p>
      </ScrollRegion>,
    )
    const observer = FakeResizeObserver.instances.at(-1)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()

    // Act: 화면이 좁아져 내용이 영역보다 넓어진다.
    vi.restoreAllMocks()
    mockWidths(900, 390)
    act(() => observer?.resize())

    // Assert
    expect(screen.getByRole('region', { name: '기간별 비용' })).toHaveAttribute('tabindex', '0')

    // Act: 화면이 다시 넓어져 내용이 영역 안에 들어간다.
    vi.restoreAllMocks()
    mockWidths(390, 900)
    act(() => observer?.resize())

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
