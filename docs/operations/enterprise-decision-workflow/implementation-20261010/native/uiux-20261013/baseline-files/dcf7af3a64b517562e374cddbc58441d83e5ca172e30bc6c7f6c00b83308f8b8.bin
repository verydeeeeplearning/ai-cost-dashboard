'use client'

import { useLayoutEffect, type RefObject } from 'react'

/** 문맥 막대의 실제 높이를 기록하는 문서의 CSS 변수다. 기본값은 tokens.css의 막대 최소 높이다. */
const BAR_OFFSET = '--bar-offset'

/**
 * 문맥 막대의 실제 높이(테두리 포함, 올림)를 문서의 CSS 변수 --bar-offset으로 기록한다. 막대는 화면 폭과 표시 항목에
 * 따라 여러 줄이 되므로, 막대 아래에 고정하는 영역은 최소 높이(--bar-height) 대신 이 값을 사용해야 막대에 가려지지
 * 않는다. 잴 수 없는 환경(서버 렌더링, ResizeObserver가 없는 테스트)에서는 기록하지 않으므로 기본값을 사용한다.
 */
export function useBarOffset(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null || typeof ResizeObserver === 'undefined') {
      return undefined
    }
    const root = document.documentElement
    const update = () => {
      root.style.setProperty(BAR_OFFSET, `${Math.ceil(element.getBoundingClientRect().height)}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element, { box: 'border-box' })
    return () => {
      observer.disconnect()
      root.style.removeProperty(BAR_OFFSET)
    }
  }, [ref])
}
