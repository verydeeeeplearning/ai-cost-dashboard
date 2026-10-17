'use client'

import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { COPY } from '@/presentation/copy'
import styles from './side-drawer.module.css'

/** 창 안에서 Tab으로 이동할 수 있는 요소다. */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * 열린 창의 수와 첫 창을 열기 전의 배경 스크롤 값이다. 창 여러 개가 겹쳐 열리면 모든 창을 닫을 때 한 번만 되돌리므로,
 * 닫는 순서와 관계없이 이전 값을 복원한다.
 */
const scrollLock = { count: 0, overflow: '' }

function lockScroll(): void {
  if (scrollLock.count === 0) {
    scrollLock.overflow = document.body.style.overflow
  }
  scrollLock.count += 1
  document.body.style.overflow = 'hidden'
}

function unlockScroll(): void {
  scrollLock.count -= 1
  if (scrollLock.count === 0) {
    document.body.style.overflow = scrollLock.overflow
  }
}

interface SideDrawerProps {
  readonly title: string
  readonly onClose: () => void
  readonly children: ReactNode
}

/**
 * 화면 오른쪽에 여는 대화 상자다. 열리면 닫기 버튼에 초점을 두고, Escape 키나 닫기 버튼으로 닫는다.
 * 닫히면 열기 전에 초점이 있던 요소로 초점을 돌려준다. 초점 이동은 창을 열고 닫을 때만 하므로, 부모가 다시
 * 렌더링하며 새 닫기 함수를 전달해도 창 안의 입력 칸에서 초점을 옮기지 않는다.
 *
 * 창은 문서 본문에 직접 렌더링한다. 따라서 창을 여는 요소(예를 들어 문맥 막대)의 쌓임 순서와 머리글 구조에 묶이지
 * 않는다. 또한 창을 연 동안 Tab 이동을 창 안에 두고, 창 뒤의 페이지가 스크롤되지 않게 한다.
 */
export function SideDrawer({ title, onClose, children }: SideDrawerProps) {
  const titleId = useId()
  const drawerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const closeByKey = useEffectEvent(() => onClose())
  useEffect(() => {
    const previous = document.activeElement
    lockScroll()
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeByKey()
      } else if (event.key === 'Tab') {
        keepFocusInside(event, drawerRef.current)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      unlockScroll()
      if (previous instanceof HTMLElement || previous instanceof SVGElement) {
        previous.focus()
      }
    }
  }, [])
  // 창은 사용자가 연 뒤에만 렌더링하므로 서버 렌더링에서는 그리지 않는다.
  if (typeof document === 'undefined') {
    return null
  }
  return createPortal(
    <div className={styles.backdrop}>
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.drawer}
      >
        {/* 창의 머리글이 페이지의 banner 랜드마크가 되지 않도록 header 요소를 쓰지 않는다. */}
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
            {COPY.evidence.close}
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Tab 이동이 창의 처음이나 끝을 넘으면 반대쪽 끝으로 초점을 옮긴다. 초점이 창 밖에 있으면 이동 방향에 맞춰 처음이나 끝으로 옮긴다.
 * 초점이 마지막 초점 요소 뒤나 처음 초점 요소 앞의 요소(예를 들어 tabIndex가 -1인 목록 제목)에 있어도 같다. 화면에
 * 그리지 않는 요소(예를 들어 접힌 영역의 입력 칸)는 초점을 받을 수 없으므로 처음과 끝에서 뺀다.
 */
function keepFocusInside(event: KeyboardEvent, drawer: HTMLElement | null) {
  if (drawer === null) {
    return
  }
  const focusable = [...drawer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => typeof element.checkVisibility !== 'function' || element.checkVisibility(),
  )
  const first = focusable[0]
  const last = focusable.at(-1)
  if (first === undefined || last === undefined) {
    return
  }
  const active = document.activeElement
  if (active === null || !drawer.contains(active)) {
    event.preventDefault()
    if (event.shiftKey) last.focus()
    else first.focus()
  } else if (event.shiftKey && (active === first || precedes(active, first))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || precedes(last, active))) {
    event.preventDefault()
    first.focus()
  }
}

/** 문서 순서에서 앞 요소가 뒤 요소보다 앞에 있는지다. 뒤 요소가 앞 요소의 자손이어도 앞에 있다고 본다. */
function precedes(before: Element, after: Element): boolean {
  return (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}
