'use client'
import { useEffect } from 'react'
import { usePresentationNavigation } from './presentation-navigation-context'

const guards = new Map<symbol, { dirty: boolean; busy: boolean }>()
let detach: (() => void) | null = null
function listen() {
  let approved = false
  const unload = (event: BeforeUnloadEvent) => {
    if (!approved) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  const leave = (event: MouseEvent) => {
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
    if (
      !link ||
      link.href === window.location.href ||
      (link.hash &&
        link.pathname === window.location.pathname &&
        link.search === window.location.search) ||
      link.target === '_blank' ||
      link.hasAttribute('download') ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    if ([...guards.values()].some((g) => g.busy)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      window.alert('저장 결과를 확인하고 있습니다. 처리가 끝난 뒤 이동해 주세요.')
      return
    }
    if (
      !window.confirm(
        '저장하지 않은 변경이 있습니다. 이동하면 입력이 사라집니다. 변경을 버리고 이동할까요?',
      )
    ) {
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    approved = true
    setTimeout(() => {
      approved = false
    }, 0)
  }
  window.addEventListener('beforeunload', unload)
  document.addEventListener('click', leave, true)
  return () => {
    window.removeEventListener('beforeunload', unload)
    document.removeEventListener('click', leave, true)
  }
}
/** 여러 입력을 한 번에 보호합니다. 로컬 사례 링크는 문서 이동으로 뒤로가기도 보호합니다. */
export function usePresentationEditGuard(dirty: boolean, busy = false) {
  const enabled = !!usePresentationNavigation()
  useEffect(() => {
    if (!enabled || (!dirty && !busy)) return
    const token = Symbol()
    guards.set(token, { dirty, busy })
    detach ??= listen()
    return () => {
      guards.delete(token)
      if (!guards.size) {
        detach?.()
        detach = null
      }
    }
  }, [enabled, dirty, busy])
}
