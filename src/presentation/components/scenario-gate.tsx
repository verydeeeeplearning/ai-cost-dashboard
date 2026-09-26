import type { ReactNode } from 'react'
import { COPY } from '@/presentation/copy'
import type { ReadyScenario, ScenarioLoadState } from '@/presentation/state/scenario-store'
import styles from './scenario-gate.module.css'

interface ScenarioGateProps {
  readonly state: ScenarioLoadState
  readonly onStartWithDefault: () => void
  readonly children: (state: ReadyScenario) => ReactNode
}

/**
 * 시나리오를 준비한 뒤 화면을 표시한다. 공유 링크를 복원할 수 없으면 기본값으로 대체하지 않고,
 * 사유를 알린 뒤 사용자가 기본 시나리오로 시작할지 정하게 한다.
 */
export function ScenarioGate({ state, onStartWithDefault, children }: ScenarioGateProps) {
  if (state.status === 'loading') {
    return <p role="status">{COPY.gate.loading}</p>
  }
  if (state.status === 'ready') {
    return <>{children(state)}</>
  }
  const { code, message } = state.error
  const text =
    code === 'SHARE_STATE_INVALID' || code === 'SHARE_STATE_VERSION_MISMATCH'
      ? COPY.gate[code]
      : COPY.gate.other(code, message)
  return (
    <div role="alert" className={styles.alert}>
      <p>{text}</p>
      <button type="button" className={styles.button} onClick={onStartWithDefault}>
        {COPY.gate.startWithDefault}
      </button>
    </div>
  )
}
