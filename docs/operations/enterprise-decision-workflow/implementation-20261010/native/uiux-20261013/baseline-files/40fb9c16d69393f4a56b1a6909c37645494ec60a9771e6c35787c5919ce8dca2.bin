'use client'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { SharedRevisionDto } from '@/application/platform/dtos/sharing'
import { StoredReportDocument } from './stored-report'
import { PlatformTable } from './platform-table'
import { formatLocalDateTime, groupDigits } from '@/presentation/view-models/format'
import styles from './platform-projects.module.css'

export function SharedRevision({
  revision,
  error = false,
  onExport,
  copyControls,
  onOpenBrowserCopy,
}: {
  readonly revision: SharedRevisionDto | null
  readonly error?: boolean
  readonly onExport?: (format: 'json' | 'csv') => void
  readonly copyControls?: ReactNode
  readonly onOpenBrowserCopy?: () => void
}) {
  if (error)
    return (
      <div className={styles.page}>
        <h1>공개 개정본</h1>
        <p role="alert">링크를 열 수 없다. 링크가 폐기되었거나 주소가 잘못되었다.</p>
        <p>
          링크를 보낸 사람에게 새 링크를 요청할 수 있다. 또는 <Link href="/">검토 홈</Link>에서 새
          검토를 시작할 수 있다.
        </p>
      </div>
    )
  if (!revision)
    return (
      <div className={styles.page}>
        <h1>공개 개정본</h1>
        <p role="status">공개 개정본을 불러오는 중이다.</p>
      </div>
    )
  const document = revision.run?.resultDocument
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{revision.scenarioName}</h1>
          <p>
            공개 개정본 · 개정 {revision.revisionNumber} · 저장{' '}
            {formatLocalDateTime(revision.savedAt)}
          </p>
          <p>
            {revision.release.title} · 가격 기준 {revision.release.priceAsOf}
          </p>
        </div>
        {copyControls}
      </header>
      <p>공개 링크로 공유한 시나리오다. 링크를 아는 사람은 로그인 없이 볼 수 있다.</p>
      <button type="button" onClick={onOpenBrowserCopy}>
        대시보드에서 열기(내 브라우저의 사본)
      </button>
      <section className={styles.panel}>
        <h2>저장 입력</h2>
        <p>저장 당시의 입력과 결과다. 입력을 바꾸려면, 프로젝트로 복사한다.</p>
        <PlatformTable label="저장 입력">
          <thead>
            <tr>
              <th scope="col">기간</th>
              <th scope="col">직원 수</th>
            </tr>
          </thead>
          <tbody>
            {revision.input.periods.map((period, index) => (
              <tr key={period.periodId}>
                <th scope="row">
                  {document?.periods.find((p) => p.periodId === period.periodId)?.label ??
                    `기간 ${index + 1}`}
                </th>
                <td>{groupDigits(period.employees)}명</td>
              </tr>
            ))}
          </tbody>
        </PlatformTable>
        <details>
          <summary>업무별 선택</summary>
          <PlatformTable label="공개 업무별 선택">
            <thead>
              <tr>
                <th scope="col">업무</th>
                <th scope="col">선택 대안</th>
              </tr>
            </thead>
            <tbody>
              {revision.input.workloads.map((workload, index) => {
                const saved = document?.workloads.find((w) => w.workloadId === workload.workloadId)
                return (
                  <tr key={workload.workloadId}>
                    <th scope="row">{saved?.name ?? `업무 ${index + 1}`}</th>
                    <td>{saved?.optionName ?? '계산 결과 없음'}</td>
                  </tr>
                )
              })}
            </tbody>
          </PlatformTable>
        </details>
      </section>
      {document && revision.run ? (
        <>
          <div className={styles.actions}>
            <button type="button" onClick={() => window.print()}>
              인쇄
            </button>
            <button type="button" onClick={() => onExport?.('json')}>
              JSON 내려받기
            </button>
            <button type="button" onClick={() => onExport?.('csv')}>
              CSV 내려받기
            </button>
          </div>
          <StoredReportDocument document={document} record={revision.run} heading="h2" publicView />
        </>
      ) : (
        <section className={styles.panel}>
          <h2>계산 결과</h2>
          <p>완료한 계산 결과가 없다. 입력을 복사해 다시 계산한다.</p>
        </section>
      )}
    </div>
  )
}
