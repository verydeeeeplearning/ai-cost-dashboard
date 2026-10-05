'use client'
import Link from 'next/link'
import { useId, useState } from 'react'
import styles from './review-home.module.css'

/** 새 검토의 순서다. 왼쪽 메뉴의 검토 단계와 같은 단계 이름을 사용한다. */
const STEPS = [
  { name: '업무·조건', text: '업무별 수요, 품질 등급, 데이터 조건을 입력한다.' },
  {
    name: '대안 비교·조합',
    text: '모델과 공급 방식을 비교하고, 업무별 조합과 기준 조합을 정한다.',
  },
  { name: '검토·승인', text: '결론과 근거를 확인하고, 저장한 실행으로 예산 승인을 검토한다.' },
] as const

/** 검토할 입력이 없는 홈이다. 합계를 만들지 않고 기존 입력·프로젝트·고정 실행 선택으로 연결한다. */
export function ReviewHome({
  hasDraft,
  onStartNew,
}: {
  readonly hasDraft: boolean
  readonly onStartNew: () => Promise<void>
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState(false)
  const startHeadingId = useId(),
    savedHeadingId = useId()
  const start = async () => {
    setPending(true)
    setError(false)
    try {
      await onStartNew()
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <div className={styles.home} data-testid="review-start">
      <section className={styles.start} aria-labelledby={startHeadingId}>
        <h2 id={startHeadingId} className={styles.heading}>
          검토할 안을 선택한다
        </h2>
        <p className={styles.lead}>
          {hasDraft
            ? '이 탭에서 새 검토를 작성 중이다. 전체 수요와 최초 기준 조합을 확인하면 견적을 계산한다.'
            : '업무와 수요를 입력하거나 저장한 안을 선택한다.'}
        </p>
        <ol className={styles.steps} aria-label="검토 순서">
          {STEPS.map((step, index) => (
            <li key={step.name} className={styles.step}>
              <span className={styles.stepMarker} aria-hidden="true">
                {index + 1}
              </span>
              <span className={styles.stepName}>{step.name}</span>
              <span className={styles.stepText}>{step.text}</span>
            </li>
          ))}
        </ol>
        <div className={styles.primary}>
          <button
            type="button"
            className={styles.startButton}
            disabled={pending}
            onClick={() => void start()}
          >
            새 검토 시작
          </button>
          {hasDraft ? (
            <Link className={styles.secondaryLink} href="/workloads">
              업무·조건에서 계속 검토
            </Link>
          ) : null}
        </div>
        <p className={styles.note}>
          신규·부분 입력에는 개인화된 비용 합계와 절감률을 표시하지 않는다.
          {hasDraft
            ? ' 새 검토를 시작하면 현재 초안의 입력을 비운다. 입력을 이어가려면 업무·조건에서 계속 검토를 선택한다.'
            : null}
        </p>
        {error ? (
          <p role="alert" className={styles.alert}>
            현재 자료를 불러오지 못했다. 현재 입력을 유지한다. 다시 시작할 수 있다.
          </p>
        ) : null}
        {pending ? (
          <p role="status" className={styles.note}>
            새 검토의 현재 자료를 확인하는 중이다.
          </p>
        ) : null}
      </section>
      <section className={styles.saved} aria-labelledby={savedHeadingId}>
        <h2 id={savedHeadingId} className={styles.heading}>
          저장한 안 열기
        </h2>
        <ul className={styles.savedLinks}>
          <li>
            <Link className={styles.savedLink} href="/projects">
              기존안 재검토
            </Link>
            <span className={styles.savedText}>
              프로젝트에 저장한 시나리오를 열어 조건을 바꾼다.
            </span>
          </li>
          <li>
            <Link className={styles.savedLink} href="/projects">
              저장 결과 승인 검토
            </Link>
            <span className={styles.savedText}>
              승인 검토는 프로젝트에서 고정 실행을 선택한다. 현재 편집값을 승인하지 않는다.
            </span>
          </li>
        </ul>
        <p className={styles.example}>
          <Link href="/?example=1" target="_blank" rel="noopener noreferrer">
            예시 보기
          </Link>
          는 별도 탭에서 연다. 작성 중인 초안을 바꾸지 않는다.
        </p>
      </section>
    </div>
  )
}
