import type { CSSProperties, ReactNode } from 'react'
import styles from './dashboard-grid.module.css'
import summaryCard from './summary-card.module.css'

interface DashboardRowProps {
  /** 열마다 차지하는 비율(fr)이다. 예를 들어 [7, 5]는 7:5로 나눈다. */
  readonly columns: readonly number[]
  /** 칸을 판 하나로 묶고 칸 사이를 1px 선으로 나눈다. 함께 읽는 내용(예: 추천 조합과 절감 기회)에 사용한다. */
  readonly joined?: boolean
  readonly children: ReactNode
}

/**
 * 넓은 화면에서 카드를 같은 높이로 나란히 두는 행이다. 1280px 미만에서는 한 열로 바뀐다.
 * data-layout-row 표시는 화면 배치 점검(E2E)이 같은 행 카드의 높이를 비교하는 데 사용한다.
 */
export function DashboardRow({ columns, joined = false, children }: DashboardRowProps) {
  const style = {
    '--row-columns': columns.map((fraction) => `minmax(0, ${fraction}fr)`).join(' '),
  } as CSSProperties
  return (
    <div
      className={joined ? `${styles.row} ${styles.joined}` : styles.row}
      style={style}
      data-layout-row
    >
      {children}
    </div>
  )
}

interface PanelProps {
  /** 카드 제목 요소의 id다. 지정하면 제목으로 이름을 붙인 영역(section)으로 표시한다. */
  readonly labelledBy?: string
  readonly children: ReactNode
}

/** 대시보드 카드다. 모든 화면의 카드가 같은 테두리, 여백, 배경을 사용한다. */
export function Panel({ labelledBy, children }: PanelProps) {
  return labelledBy === undefined ? (
    <div className={summaryCard.card}>{children}</div>
  ) : (
    <section aria-labelledby={labelledBy} className={summaryCard.card}>
      {children}
    </section>
  )
}
