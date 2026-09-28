'use client'
import Link from 'next/link'
import type { RevisionDetailDto } from '@/application/platform/dtos/projects'
import styles from './scenario-context.module.css'

export function ScenarioContext({
  revision,
  dirty,
  canWrite,
  saving,
  failed,
  clientKey,
  clientEngine,
  notice,
  onSave,
}: {
  readonly revision: RevisionDetailDto
  readonly dirty: boolean
  readonly canWrite: boolean
  readonly saving: boolean
  readonly failed: boolean
  readonly clientKey?: string
  readonly clientEngine?: string
  readonly notice?: string | null
  readonly onSave: () => void
}) {
  const mismatch =
    clientKey !== undefined &&
    revision.run?.calculationKey != null &&
    revision.run?.calculationKey !== clientKey
  return (
    <div className={styles.row} aria-label="저장한 개정본 작업 문맥">
      <div className={styles.path}>
        <Link href={`/projects/${revision.projectId}`}>{revision.project.name}</Link>
        <span>›</span>
        <Link
          href={`/projects/${revision.projectId}/scenarios/${revision.scenarioId}?revision=${revision.id}`}
        >
          {revision.scenario.name}
        </Link>
        <span>· 개정 {revision.number}</span>
      </div>
      <strong role="status">
        {saving ? '저장 중' : failed ? '저장 실패' : dirty ? '저장하지 않은 변경 있음' : '저장됨'}
      </strong>
      {canWrite ? (
        <button
          type="button"
          disabled={
            !dirty ||
            saving ||
            revision.scenario.status === 'archived' ||
            revision.project.status === 'archived'
          }
          onClick={onSave}
        >
          새 개정본 저장
        </button>
      ) : (
        <span>새 개정본을 저장하려면, 편집자 역할이 필요하다.</span>
      )}
      {mismatch ? (
        <div className={styles.note}>
          <strong>저장 기록과 다름</strong>
          <p>
            저장한 결과는 계산 엔진 {revision.run?.engineVersion}으로 계산했다. 현재 화면은 계산
            엔진 {clientEngine ?? '확인 중'}으로 계산한다. 저장한 결과는 개정 이력 화면에서
            확인한다.
          </p>
        </div>
      ) : null}
      {notice ? (
        <p className={styles.note} role="status">
          {notice}
        </p>
      ) : null}
    </div>
  )
}
