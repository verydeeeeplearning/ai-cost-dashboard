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

/**
 * 초점을 받을 수 있는 요소의 선택자다. 넘치는 부분에 초점을 받을 수 있는 요소가 있으면, 키보드 사용자는 해당 요소로
 * 초점을 옮겨 영역을 스크롤할 수 있다. 다만 선택자와 일치하는 요소 중 비활성 요소, tabindex가 음수인 요소, inert 안의
 * 요소, 표시하지 않는 요소는 초점을 받지 않으므로, `tabbable`로 한 번 더 확인한다.
 */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * 영역을 키보드로 스크롤하려면 영역 자체에 초점이 필요한지 확인한다. 내용이 영역보다 넓고, 안쪽의 요소로 초점을 옮겨도
 * 내용의 오른쪽 끝까지 볼 수 없으면 필요하다. 예를 들어 Safari는 Chromium과 달리 스크롤 영역에 초점을 자동으로 주지
 * 않으므로, 이 경우 표의 오른쪽 열을 키보드로 볼 수 없다. 또한 행마다 첫 열에만 버튼이 있는 표나, 입력 칸 오른쪽에 계산
 * 열이 있는 표는 초점을 옮겨도 오른쪽 열이 보이지 않으므로 영역 자체에 초점이 필요하다.
 */
export function useKeyboardScroll(ref: RefObject<HTMLElement | null>): boolean {
  const [needed, setNeeded] = useState(false)
  const measure = useCallback((): boolean | undefined => {
    const element = ref.current
    if (element === null) {
      return undefined
    }
    // 소수점 폭의 반올림 차이를 넘침으로 보지 않도록 1px을 허용한다.
    return element.scrollWidth > focusReach(element) + 1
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
 * Tab 이동만으로 볼 수 있는 내용의 오른쪽 끝(px)이다. 브라우저는 초점을 받은 요소가 보이도록 영역을 스크롤하므로, 오른쪽
 * 끝은 처음 보이는 폭과 초점 요소가 있는 셀(셀이 없으면 요소)의 오른쪽 끝 중 가장 먼 위치다. 셀을 기준으로 하므로 마지막
 * 열의 입력 칸 오른쪽에 남는 셀 여백은 볼 수 없는 내용으로 보지 않는다. 또한 위치는 영역을 스크롤하지 않은 상태의 내용
 * 좌표로 비교한다.
 */
function focusReach(element: HTMLElement): number {
  const contentLeft = element.getBoundingClientRect().left + element.clientLeft - element.scrollLeft
  return Array.from(element.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(tabbable)
    .reduce((reach, item) => {
      const cell = item.closest('td, th')
      const box = cell !== null && element.contains(cell) ? cell : item
      return Math.max(reach, box.getBoundingClientRect().right - contentLeft)
    }, element.clientWidth)
}

/**
 * Tab 이동으로 초점을 받을 수 있는 요소인지 확인한다. 비활성 요소(버튼, 입력, 선택 상자), tabindex가 음수인 요소, inert
 * 안의 요소는 초점을 받지 않는다. 또한 표시하지 않는 요소(display, visibility, 접힌 details의 내용)도 초점을 받지
 * 않으므로, 브라우저가 `checkVisibility`를 제공하면 표시 여부를 확인한다. 반면 `checkVisibility`가 없는 브라우저에서는
 * 표시 여부를 확인하지 않는다.
 */
function tabbable(item: HTMLElement): boolean {
  if (item.tabIndex < 0 || item.matches(':disabled') || item.closest('[inert]') !== null) {
    return false
  }
  return (
    typeof item.checkVisibility !== 'function' ||
    // Chromium 105~120은 이전 이름(checkVisibilityCSS)만 인식하므로 두 이름을 함께 전달한다.
    item.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })
  )
}

/** 키보드로 스크롤하는 영역의 속성이다. 필요할 때만 초점 순서에 추가하고, 화면 낭독기가 읽을 영역 이름을 설정한다. */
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
 * 가로로 넘칠 수 있는 표 영역이다. 넘치고, 안쪽의 요소로 초점을 옮겨도 내용의 오른쪽 끝까지 볼 수 없으면 영역에 초점을
 * 줄 수 있게 해, 키보드 사용자가 방향키로 스크롤할 수 있다. 넘치지 않으면 초점 순서에 추가하지 않는다.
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
