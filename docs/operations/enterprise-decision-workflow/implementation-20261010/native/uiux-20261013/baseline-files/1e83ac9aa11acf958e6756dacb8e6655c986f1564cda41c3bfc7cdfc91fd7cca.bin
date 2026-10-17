import type { ReactNode } from 'react'
import Link from 'next/link'
import { COPY } from '@/presentation/copy'
import type { ReadyScenario, ScenarioLoadState } from '@/presentation/state/scenario-store'
import type { ScreenErrorDto } from '@/presentation/view-models/screen-result'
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
  if (state.status === 'draft')
    return (
      <div className={styles.alert}>
        <p role="status">{COPY.gate.draft}</p>
        <Link href="/workloads">{COPY.gate.workloads}</Link>
        <button type="button" className={styles.button} onClick={onStartWithDefault}>
          {COPY.gate.example}
        </button>
      </div>
    )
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

interface CalculationFailureProps {
  /** 화면별 실패 문구다. */
  readonly text: string
  readonly error: ScreenErrorDto
  /** 없으면 기본 시나리오로 시작하는 버튼을 표시하지 않는다. */
  readonly onStartWithDefault?: () => void
}

/**
 * 화면의 처음 계산이 실패했을 때의 알림이다. 이전 결과가 없어 계산 조건 표를 그릴 수 없으므로, 입력 오류 항목을
 * 나열하고 기본 시나리오로 다시 시작할 수 있게 한다. 예를 들어 입력 오류가 있는 시나리오를 새로 고친 경우다.
 */
export function CalculationFailure({ text, error, onStartWithDefault }: CalculationFailureProps) {
  return (
    <div role="alert" className={styles.alert}>
      <p>{text}</p>
      {error.issues.length === 0 ? null : (
        <ul className={styles.issues}>
          {error.issues.map((issue, index) => (
            // 조작한 공유 링크에는 같은 경로와 코드의 오류가 여러 번 있을 수 있으므로 순번을 key에 포함한다.
            <li key={`${index}:${issue.path}:${issue.code}`}>
              {COPY.gate.issue(issue.message, issue.path)}
            </li>
          ))}
        </ul>
      )}
      {onStartWithDefault === undefined ? null : (
        <>
          <p className={styles.hint}>
            {error.code === 'INVALID_SCENARIO'
              ? COPY.gate.startWithDefaultHint
              : COPY.gate.startWithDefaultHintOther}
          </p>
          <button type="button" className={styles.button} onClick={onStartWithDefault}>
            {COPY.gate.startWithDefault}
          </button>
        </>
      )}
    </div>
  )
}
