'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'

/** 초점을 받을 수 있는 요소다. 넘치는 부분에 이 요소가 있으면 그 요소로 초점을 옮겨 영역을 스크롤할 수 있다. */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * 영역을 키보드로 스크롤하려면 영역 자체에 초점이 필요한지 확인한다. 내용이 영역보다 넓고, 넘치는 부분에 초점을 받을
 * 요소가 없으면 필요하다. 예를 들어 Safari는 Chromium과 달리 스크롤 영역에 초점을 자동으로 주지 않으므로, 이 경우 표의
 * 오른쪽 열을 키보드로 볼 수 없다. 또한 행마다 첫 열에만 버튼이 있는 표는 버튼으로 초점을 옮겨도 오른쪽 열이 보이지
 * 않으므로 영역 자체에 초점이 필요하다.
 */
export function useKeyboardScroll(ref: RefObject<HTMLElement | null>): boolean {
  const [needed, setNeeded] = useState(false)
  const measure = useCallback((): boolean | undefined => {
    const element = ref.current
    if (element === null) {
      return undefined
    }
    // 소수점 폭의 반올림 차이를 넘침으로 보지 않도록 1px을 허용한다.
    const overflows = element.scrollWidth > element.clientWidth + 1
    return overflows && !reachesOverflow(element)
  }, [ref])
  const update = useCallback(() => {
    const required = measure()
    if (required === undefined) {
      return
    }
    // 영역에 초점이 있는 동안에는 넘치지 않게 되어도 초점 순서에서 빼지 않는다. 빼면 초점이 문서 본문으로 이동해 키보드
    // 사용자가 위치를 잃기 때문이다. 예를 들어 화면을 확대·축소하거나 기기를 회전한 경우다.
    setNeeded((current) => required || (current && document.activeElement === ref.current))
  }, [measure, ref])

  // 내용이 바뀌어 다시 그리면 다시 확인한다. 값이 같으면 React는 다시 그리지 않는다.
  useLayoutEffect(() => {
    update()
  })

  // 초점이 영역을 벗어나면 다시 확인한다. 초점이 다른 요소로 옮겨 가는 동안에는 영역에 초점이 없으므로 초점 순서에서
  // 뺄 수 있다. 반면 창이나 탭을 바꿔 페이지가 초점을 잃으면 브라우저는 초점 요소를 그대로 둔 채 focusout 이벤트를
  // 보내므로, 이때는 영역을 유지해 페이지로 돌아온 뒤 같은 위치에서 이어서 이동할 수 있게 한다.
  useEffect(() => {
    const element = ref.current
    if (element === null) {
      return undefined
    }
    element.addEventListener('focusout', update)
    return () => element.removeEventListener('focusout', update)
  }, [ref, update])

  // 화면 폭이 바뀌어 영역의 폭이 바뀌면 다시 확인한다.
  useEffect(() => {
    const element = ref.current
    if (element === null || typeof ResizeObserver === 'undefined') {
      return undefined
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, update])

  return needed
}

/**
 * 넘치는 부분에 초점을 받을 요소가 있는지 확인한다. 그런 요소가 있으면 Tab으로 초점을 옮길 때 브라우저가 영역을
 * 스크롤하므로, 넘치는 열을 키보드로 볼 수 있다. 요소의 위치는 영역을 스크롤하지 않은 상태의 내용 좌표로 비교하고,
 * 소수점 폭의 반올림 차이는 넘친 것으로 보지 않도록 1px을 허용한다.
 */
function reachesOverflow(element: HTMLElement): boolean {
  const contentLeft = element.getBoundingClientRect().left + element.clientLeft - element.scrollLeft
  const visibleWidth = element.clientWidth + 1
  return Array.from(element.querySelectorAll(FOCUSABLE)).some(
    (item) => item.getBoundingClientRect().right - contentLeft > visibleWidth,
  )
}

/** 키보드로 스크롤하는 영역의 속성이다. 필요할 때만 초점 순서에 추가하고, 화면 낭독기가 읽을 영역 이름을 둔다. */
export function keyboardScrollProps(needed: boolean, label: string) {
  return needed ? { tabIndex: 0, role: 'region', 'aria-label': label } : {}
}

interface ScrollRegionProps {
  /** 화면 낭독기가 읽을 영역 이름이다. */
  readonly label: string
  readonly className?: string | undefined
  readonly children: ReactNode
}

/**
 * 가로로 넘칠 수 있는 표 영역이다. 넘치고 영역 안에 초점을 받을 요소가 없으면 영역에 초점을 줄 수 있게 해, 키보드
 * 사용자가 방향키로 스크롤할 수 있다. 넘치지 않으면 초점 순서에 추가하지 않는다.
 */
export function ScrollRegion({ label, className, children }: ScrollRegionProps) {
  const ref = useRef<HTMLDivElement>(null)
  const needed = useKeyboardScroll(ref)
  return (
    <div ref={ref} className={className} {...keyboardScrollProps(needed, label)}>
      {children}
    </div>
  )
}
