'use client'

import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from 'react'
import { COPY } from '@/presentation/copy'
import styles from './side-drawer.module.css'

interface SideDrawerProps {
  readonly title: string
  readonly onClose: () => void
  readonly children: ReactNode
}

/**
 * 화면 오른쪽에 여는 대화 상자다. 열리면 닫기 버튼에 초점을 두고, Escape 키나 닫기 버튼으로 닫는다.
 * 닫히면 열기 전에 초점이 있던 요소로 초점을 돌려준다. 초점 이동은 창을 열고 닫을 때만 하므로, 부모가 다시
 * 렌더링하며 새 닫기 함수를 전달해도 창 안의 입력 칸에서 초점을 옮기지 않는다.
 */
export function SideDrawer({ title, onClose, children }: SideDrawerProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const closeByKey = useEffectEvent(() => onClose())
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeByKey()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous instanceof HTMLElement) {
        previous.focus()
      }
    }
  }, [])
  return (
    <div className={styles.backdrop}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.drawer}>
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
            {COPY.evidence.close}
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}
