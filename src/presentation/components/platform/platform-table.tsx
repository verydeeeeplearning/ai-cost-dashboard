import type { ReactNode } from 'react'
import styles from './platform-table.module.css'

/** 조직, 계정, 감사 화면에서 같은 표 간격과 가로 스크롤을 사용한다. */
export function PlatformTable({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactNode
}) {
  return (
    <div className={styles.scroll}>
      <table aria-label={label} className={styles.table}>
        {children}
      </table>
    </div>
  )
}
