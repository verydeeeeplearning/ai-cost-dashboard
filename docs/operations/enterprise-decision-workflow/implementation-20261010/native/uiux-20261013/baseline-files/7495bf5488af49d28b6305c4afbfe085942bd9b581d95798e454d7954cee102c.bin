'use client'

import { useId, useState } from 'react'
import { COPY } from '@/presentation/copy'
import styles from './page-header.module.css'

/** 화면 제목 막대다. 제목을 한 줄로 표시하고, 화면 설명은 설명 버튼을 누를 때 연다. */
export function PageHeader({
  title,
  description,
}: {
  readonly title: string
  readonly description: string
}) {
  const [open, setOpen] = useState(false)
  const descriptionId = useId()
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={descriptionId}
        onClick={() => setOpen((current) => !current)}
      >
        {COPY.pageHeader.help}
      </button>
      {open ? (
        <p id={descriptionId} className={styles.description}>
          {description}
        </p>
      ) : null}
    </header>
  )
}
