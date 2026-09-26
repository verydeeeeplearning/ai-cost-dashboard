'use client'

import { useLayoutEffect, useRef, useState } from 'react'

/**
 * 요소의 콘텐츠 너비를 잰다. 처음 너비는 화면을 그리기 전에 재므로 기본 너비로 먼저 그렸다가 다시 그리는
 * 일이 없다. 이후 변화는 ResizeObserver로 따라간다. 잴 수 없는 환경(서버 렌더링, 테스트)에서는 값이 없다.
 */
export function useElementWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number>()
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return undefined
    }
    const update = (measured: number) => {
      const floored = Math.floor(measured)
      if (floored > 0) {
        setWidth(floored)
      }
    }
    update(contentWidth(element))
    if (typeof ResizeObserver === 'undefined') {
      return undefined
    }
    const observer = new ResizeObserver((entries) => update(entries[0]?.contentRect.width ?? 0))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** 안쪽 여백을 뺀 너비다. ResizeObserver가 알려주는 콘텐츠 너비와 같은 기준이다. */
function contentWidth(element: HTMLElement): number {
  const style = getComputedStyle(element)
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
  return element.clientWidth - padding
}
