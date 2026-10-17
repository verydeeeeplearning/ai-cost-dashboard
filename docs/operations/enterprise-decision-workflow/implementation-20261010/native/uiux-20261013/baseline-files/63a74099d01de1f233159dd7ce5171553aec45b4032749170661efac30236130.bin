import { COPY } from '@/presentation/copy'
import {
  comparabilityChecks,
  type ComparabilityCheckInput,
} from '@/presentation/view-models/comparability-checks'
import styles from './comparability-checklist.module.css'

/**
 * 선택 조합의 비교 조건을 항목별로 점검한 결과다. 첫 항목은 가격 검증 상태다. 상태는 기호와 함께 '통과', '주의',
 * '불일치' 문구로도 표시한다.
 */
export function ComparabilityChecklist({
  subject,
  groupPassed = false,
  ...props
}: ComparabilityCheckInput & {
  /** true이면 확인이 필요한 항목을 먼저 표시하고, 통과한 항목은 마지막 한 줄로 묶는다. 요약 화면이 사용한다. */
  readonly groupPassed?: boolean
  /** 조합 금액의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. 요약 화면은 추천 조합 기준이면 '추천 조합'을 지정한다. */
  readonly subject?: string
}) {
  const { checklist } = COPY
  const checks = comparabilityChecks(props)
  const passed = groupPassed ? checks.filter((item) => item.state === 'ok') : []
  const shown = groupPassed ? checks.filter((item) => item.state !== 'ok') : checks
  return (
    <ul className={styles.list} aria-label={checklist.label(subject)}>
      {shown.map((item) => (
        <li key={item.text} data-state={item.state} className={styles.item}>
          <span className={styles.srOnly}>{checklist.state[item.state]}</span>
          <span className={styles.text}>
            {item.text}
            {item.details.map((detail) => (
              <span key={detail} className={styles.detail}>
                {detail}
              </span>
            ))}
          </span>
        </li>
      ))}
      {passed.length === 0 ? null : (
        <li data-state="ok" className={styles.item}>
          <span className={styles.text}>
            {checklist.passedGroup(passed.length)}
            <span className={styles.detail}>{passed.map((item) => item.text).join(' · ')}</span>
          </span>
        </li>
      )}
    </ul>
  )
}
