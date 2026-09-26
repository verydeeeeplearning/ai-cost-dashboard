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

/** 초점을 받을 수 있는 요소다. 영역 안에 이 요소가 있으면 그 요소로 초점을 옮겨 영역을 스크롤할 수 있다. */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * 영역을 키보드로 스크롤하려면 영역 자체에 초점이 필요한지 확인한다. 내용이 영역보다 넓고 영역 안에 초점을 받을 요소가
 * 없으면 필요하다. 예를 들어 Safari는 Chromium과 달리 스크롤 영역에 초점을 자동으로 주지 않으므로, 이 경우 표의 오른쪽
 * 열을 키보드로 볼 수 없다.
 */
export function useKeyboardScroll(ref: RefObject<HTMLElement | null>): boolean {
  const [needed, setNeeded] = useState(false)
  const update = useCallback(() => {
    const element = ref.current
    if (element === null) {
      return
    }
    // 소수점 폭의 반올림 차이를 넘침으로 보지 않도록 1px을 허용한다.
    const overflows = element.scrollWidth > element.clientWidth + 1
    setNeeded(overflows && element.querySelector(FOCUSABLE) === null)
  }, [ref])

  // 내용이 바뀌어 다시 그리면 다시 확인한다. 값이 같으면 React는 다시 그리지 않는다.
  useLayoutEffect(() => {
    update()
  })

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
