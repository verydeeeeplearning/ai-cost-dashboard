'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Panel } from './dashboard-grid'
import styles from './review-home.module.css'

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
    <div className={styles.home}>
      <Panel>
        <h2>검토할 안을 선택한다</h2>
        <p>
          {hasDraft
            ? '이 탭에서 새 검토를 작성 중이다. 전체 수요와 최초 기준 조합을 확인하면 견적을 계산한다.'
            : '업무와 수요를 입력하거나 저장한 안을 선택한다.'}
        </p>
        <p>신규·부분 입력에는 개인화된 비용 합계와 절감률을 표시하지 않는다.</p>
        <div className={styles.actions}>
          <button type="button" disabled={pending} onClick={() => void start()}>
            새 검토 시작
          </button>
          {hasDraft ? <Link href="/workloads">업무·조건에서 계속 검토</Link> : null}
          <Link href="/projects">기존안 재검토</Link>
          <Link href="/projects">저장 결과 승인 검토</Link>
        </div>
        <p>승인 검토는 프로젝트에서 고정 실행을 선택한다. 현재 편집값을 승인하지 않는다.</p>
        <p>새 검토를 시작하면 현재 초안의 입력을 비운다. 입력을 이어가려면 계속 검토를 선택한다.</p>
        {error ? (
          <p role="alert">
            현재 자료를 불러오지 못했다. 현재 입력을 유지한다. 다시 시작할 수 있다.
          </p>
        ) : null}
        {pending ? <p role="status">새 검토의 현재 자료를 확인하는 중이다.</p> : null}
      </Panel>
      <p>
        <Link href="/?example=1" target="_blank" rel="noopener noreferrer">
          예시 보기
        </Link>
        는 별도 탭에서 연다. 작성 중인 초안을 바꾸지 않는다.
      </p>
    </div>
  )
}
