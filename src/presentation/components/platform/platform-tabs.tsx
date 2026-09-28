'use client'
import { useRef } from 'react'
import styles from './platform-projects.module.css'

/** 탭 이름과 선택을 전달하며, 화살표·Home·End 키는 초점과 선택을 함께 변경한다. */
export function PlatformTabs<T extends string>({
  label,
  items,
  selected,
  onSelect,
  panelId,
}: {
  readonly label: string
  readonly items: readonly { readonly id: T; readonly label: string }[]
  readonly selected: T
  readonly onSelect: (id: T) => void
  readonly panelId: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  return (
    <div role="tablist" aria-label={label} className={styles.tabs}>
      {items.map((item, index) => (
        <button
          key={item.id}
          id={`${panelId}-${item.id}`}
          aria-controls={panelId}
          type="button"
          role="tab"
          aria-selected={selected === item.id}
          tabIndex={selected === item.id ? 0 : -1}
          ref={(element) => {
            refs.current[index] = element
          }}
          onClick={() => onSelect(item.id)}
          onKeyDown={(event) => {
            const next =
              event.key === 'ArrowRight'
                ? (index + 1) % items.length
                : event.key === 'ArrowLeft'
                  ? (index + items.length - 1) % items.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? items.length - 1
                      : null
            if (next !== null) {
              event.preventDefault()
              refs.current[next]?.focus()
              onSelect(items[next]!.id)
            }
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
