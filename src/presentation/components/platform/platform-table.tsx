import type { ReactNode } from 'react'
import { ScrollRegion } from '../scroll-region'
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
    <ScrollRegion label={`${label} 가로 스크롤`} className={styles.scroll}>
      <table aria-label={label} className={styles.table}>
        <caption className={styles.caption}>{label}</caption>
        {children}
      </table>
    </ScrollRegion>
  )
}
