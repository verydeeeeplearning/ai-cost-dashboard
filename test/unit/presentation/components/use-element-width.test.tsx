import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useElementWidth } from '@/presentation/components/use-element-width'

function Probe() {
  const [ref, width] = useElementWidth()
  return <div ref={ref}>{width === undefined ? '너비 없음' : `${width}px`}</div>
}

/** 테스트에서 요소 크기 변화를 직접 알리는 ResizeObserver다. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  disconnected = false

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this)
  }

  observe() {}

  unobserve() {}

  disconnect() {
    this.disconnected = true
  }

  resize(width: number) {
    this.callback(
      [{ contentRect: { width } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }
}

describe('useElementWidth', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeResizeObserver.instances = []
  })

  it('ResizeObserver가 없는 환경에서는 너비를 알리지 않는다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', undefined)

    // Act
    render(<Probe />)

    // Assert
    expect(screen.getByText('너비 없음')).toBeInTheDocument()
  })

  it('화면을 그리기 전에 안쪽 여백을 뺀 처음 너비를 잰다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', undefined)
    const clientWidth = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(812)

    // Act
    render(<Probe />)

    // Assert
    expect(screen.getByText('812px')).toBeInTheDocument()
    clientWidth.mockRestore()
  })

  it('요소 너비가 바뀌면 소수점을 버린 너비를 알리고, 0 이하의 너비는 무시한다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    render(<Probe />)
    const observer = FakeResizeObserver.instances[0]

    // Act
    act(() => observer?.resize(640.7))
    act(() => observer?.resize(0))

    // Assert
    expect(screen.getByText('640px')).toBeInTheDocument()
  })

  it('화면에서 사라지면 관찰을 중지한다', () => {
    // Arrange
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const { unmount } = render(<Probe />)

    // Act
    unmount()

    // Assert
    expect(FakeResizeObserver.instances[0]?.disconnected).toBe(true)
  })
})
