import type { ReactNode } from 'react'
import styles from './app-shell.module.css'

interface AppShellProps {
  /** 왼쪽 이동 막대다. */
  readonly nav: ReactNode
  /** 본문 위의 문맥 막대다. */
  readonly bar: ReactNode
  readonly children: ReactNode
}

/**
 * 대시보드 공통 틀이다. 왼쪽 이동 막대, 상단 문맥 막대, 본문으로 구성한다. 본문은 최대 폭을 제한하지 않고
 * 이동 막대 오른쪽의 전체 폭을 사용한다. 긴 문장의 읽기 폭은 각 컴포넌트에서 제한한다.
 */
export function AppShell({ nav, bar, children }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <div className={styles.navColumn}>
        <div className={styles.nav}>{nav}</div>
      </div>
      <div className={styles.column}>
        {bar}
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  )
}
