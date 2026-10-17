import type { ReactNode } from 'react'
import { COPY } from '@/presentation/copy'
import styles from './app-shell.module.css'
import { AcpHeaderTools } from './acp-header-tools'

interface AppShellProps {
  /** 왼쪽 이동 막대다. */
  readonly nav: ReactNode
  /** 본문 위의 문맥 막대다. */
  readonly bar: ReactNode
  /** 본문 끝의 다음 단계 링크다. */
  readonly next?: ReactNode
  readonly children: ReactNode
  readonly showHeaderTools?: boolean
}

/**
 * 대시보드 공통 틀이다. 왼쪽 이동 막대, 상단 문맥 막대, 본문으로 구성한다. 본문은 최대 폭을 제한하지 않고
 * 이동 막대 오른쪽의 전체 폭을 사용한다. 긴 문장의 읽기 폭은 각 컴포넌트에서 제한한다.
 */
/** 본문 바로가기 링크가 가리키는 main 영역의 ID다. */
const MAIN_ID = 'main-content'

export function AppShell({ nav, bar, next, children, showHeaderTools = true }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <a href={`#${MAIN_ID}`} className={styles.skipLink}>
        {COPY.skipToMain}
      </a>
      <div className={styles.navColumn}>
        <div className={styles.nav}>{nav}</div>
      </div>
      <div className={styles.column}>
        {showHeaderTools && (
          <div className={styles.utilityHeader}>
            <AcpHeaderTools mode="main" screen="main" scopeKey="main" />
          </div>
        )}
        {bar}
        <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
          {children}
          {next}
        </main>
      </div>
    </div>
  )
}
