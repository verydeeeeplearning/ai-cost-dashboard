'use client'

import { useId, useState } from 'react'
import { COPY } from '@/presentation/copy'
import styles from './term-tooltip.module.css'

export type GlossaryTerm = keyof typeof COPY.glossary

/**
 * 용어와 설명 풍선이다. 마우스를 올리거나 키보드 초점을 주면 설명을 표시하고, 마우스가 벗어나거나 초점을 잃거나
 * Escape 키를 누르면 닫는다. 설명은 aria-describedby로 용어 버튼에 연결한다.
 */
export function TermTooltip({ term }: { readonly term: GlossaryTerm }) {
  const [open, setOpen] = useState(false)
  const tooltipId = useId()
  const entry = COPY.glossary[term]
  return (
    <span
      className={styles.term}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className={styles.button}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
          }
        }}
      >
        {entry.term}
      </button>
      {open ? (
        <span role="tooltip" id={tooltipId} className={styles.tooltip}>
          {entry.description}
        </span>
      ) : null}
    </span>
  )
}
