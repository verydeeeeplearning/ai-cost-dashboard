import type { ReactNode } from 'react'
import type { DecisionQuestionTypeDto } from '@/application/dtos/decision-summary'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ApplicationErrorDto } from '@/application/errors'
import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import styles from './scenario-gate.module.css'

/** 공유 링크나 기본값에서 복원한 화면 상태다. 보기 방식과 결정 질문은 공유 링크에만 있다. */
export interface ReadyScenario {
  readonly status: 'ready'
  readonly scenario: ScenarioInput
  readonly viewMode?: ViewMode
  readonly questionType?: DecisionQuestionTypeDto
}

export type ScenarioLoadState =
  | { readonly status: 'loading' }
  | ReadyScenario
  | { readonly status: 'error'; readonly error: ApplicationErrorDto }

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
