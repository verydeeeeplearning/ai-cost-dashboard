'use client'
import { useState } from 'react'
import type {
  SourcePipelineStatusDto,
  InitialFxReviewDto,
} from '@/application/dtos/reference-pipeline'
import styles from './reference-pipeline-status.module.css'

const stageNames = {
  collection: '수집',
  validation: '검증',
  publication: '발행',
  manifest: '자료 묶음 확정',
  complete: '제품 반영',
}
const statusNames = {
  pending: '대기',
  running: '진행 중',
  retry: '다음 예약에서 재시도',
  held: '검토 대기',
  completed: '완료',
}
const collectionNames = {
  pending: '대기',
  running: '진행 중',
  partial: '일부 완료',
  failed: '실패',
  completed: '완료',
}
const date = (value: string | null) =>
  value === null ? '기록 없음' : value.replace('T', ' ').replace(/\.\d+Z$|Z$/, ' UTC')
export function ReferencePipelineStatus({
  rows,
  snapshotId,
  generation,
  onRetry,
  fxReview,
}: {
  readonly rows: readonly SourcePipelineStatusDto[]
  readonly snapshotId: string | null
  readonly generation: number
  readonly onRetry: (runId: string, reason: string) => Promise<void>
  readonly fxReview?: {
    readonly read: (runId: string) => Promise<InitialFxReviewDto>
    readonly approve: (runId: string, digest: string, reason: string) => Promise<void>
  }
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sources = rows.filter((row) => row.sourceId !== null)
  const research = rows.filter((row) => row.sourceId === null)
  return (
    <section className={styles.section} aria-labelledby="reference-pipeline-title">
      <h2 id="reference-pipeline-title">공개 자료 파이프라인</h2>
      {snapshotId ? (
        <p>
          적용 자료 묶음: <code>{snapshotId}</code> · 전환 번호 {generation}
        </p>
      ) : (
        <p>아직 적용한 공개 자료 묶음이 없습니다.</p>
      )}
      <p>
        수집·검증·발행·제품 반영을 구분합니다. 신규 모델, 큰 변동, 권리 미확인은 검토를 기다립니다.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className={styles.scroll} role="region" aria-label="출처 처리 상태 표" tabIndex={0}>
        <table>
          <caption>등록한 공개 출처와 처리 상태</caption>
          <thead>
            <tr>
              <th scope="col">출처</th>
              <th scope="col">진행 상태</th>
              <th scope="col">확인 시각</th>
              <th scope="col">보류 사유·재시도</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((row) => {
              const rawPending = row.collection && row.collection.runId !== row.execution?.runId
              const retryRunId = rawPending
                ? row.collection!.runId
                : row.execution && row.execution.status !== 'completed'
                  ? row.execution.runId
                  : null
              return (
                <tr key={row.sourceId}>
                  <th scope="row">
                    {row.name}
                    <br />
                    <small>
                      {row.configured ? '이용 조건 검토 기록 있음' : '이용 조건 검토 필요'}
                    </small>
                  </th>
                  <td>
                    {rawPending
                      ? row.collection!.status === 'completed'
                        ? '수집 완료 · 후처리 대기'
                        : `수집 ${collectionNames[row.collection!.status]}`
                      : row.execution
                        ? `${stageNames[row.execution.stage]} · ${statusNames[row.execution.status]}`
                        : '실행 기록 없음'}
                    <br />
                    {row.freshness.status === 'delayed'
                      ? '확인 지연'
                      : row.freshness.status === 'never_checked'
                        ? '확인 전'
                        : '확인 주기 이내'}
                  </td>
                  <td>
                    마지막 수집: {date(row.lastCollectedAt)}
                    <br />
                    검증: {date(row.execution?.verifiedAt ?? null)}
                    <br />
                    발행: {date(row.execution?.publishedAt ?? null)}
                    <br />
                    다음 확인: {date(row.freshness.nextCheckAt)}
                  </td>
                  <td>
                    <span>
                      {row.holdReason ??
                        (rawPending ? row.collection?.lastErrorCode : row.execution?.reason) ??
                        row.policy?.holdReason ??
                        '보류 없음'}
                    </span>
                    {row.execution?.reason === 'INITIAL_FX_REVIEW_REQUIRED' && fxReview && (
                      <InitialFxReview runId={row.execution.runId} services={fxReview} />
                    )}
                    {retryRunId &&
                      (rawPending || row.execution?.reason !== 'INITIAL_FX_REVIEW_REQUIRED') && (
                        <form
                          onSubmit={async (event) => {
                            event.preventDefault()
                            const reason = String(
                              new FormData(event.currentTarget).get('reason') ?? '',
                            ).trim()
                            if (!reason || busy) return
                            setBusy(row.sourceId)
                            setError(null)
                            try {
                              await onRetry(retryRunId, reason)
                            } catch {
                              setError(
                                '재시도 결과를 확인하지 못했습니다. 상태를 새로 조회해 주세요.',
                              )
                            } finally {
                              setBusy(null)
                            }
                          }}
                        >
                          <label>
                            {row.name} 재시도 사유
                            <input name="reason" required maxLength={500} />
                          </label>
                          <button type="submit" disabled={busy !== null}>
                            {busy === row.sourceId ? '처리 중' : '재시도'}
                          </button>
                        </form>
                      )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <details>
        <summary>추가 출처 등록부 {research.length}개</summary>
        <ul>
          {research.map((row) => (
            <li key={row.sourceKey}>
              {row.name}: {row.policy?.holdReason ?? '등록 준비'} · {row.policy?.intervalDays ?? 7}
              일마다 확인
              {row.sourceUrls?.map((url, index) => (
                <a key={url} href={url} target="_blank" rel="noreferrer">
                  {' '}
                  · 원문 {index + 1}
                </a>
              ))}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

function InitialFxReview({
  runId,
  services,
}: {
  readonly runId: string
  readonly services: NonNullable<Parameters<typeof ReferencePipelineStatus>[0]['fxReview']>
}) {
  const [preview, setPreview] = useState<InitialFxReviewDto | null>(null)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null)
  return (
    <details>
      <summary>초기 환율 검토</summary>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            setPreview(await services.read(runId))
          } catch {
            setError('초기 환율 검토 자료를 읽지 못했습니다.')
          } finally {
            setBusy(false)
          }
        }}
      >
        검토 자료 보기
      </button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <p>이용 조건 근거: {preview.rightsEvidence ?? '확인 필요'}</p>
          <ul>
            {preview.observations.map((row) => (
              <li key={`${row.provider}:${row.asOf}:${row.from}:${row.to}`}>
                {row.asOf} · 1 {row.from} = {row.rate} {row.to} · {row.provider}
              </li>
            ))}
          </ul>
          {preview.evidence.map((row) => (
            <p key={row.rawHash}>
              <a href={row.sourceUrl} target="_blank" rel="noreferrer">
                원문 위치
              </a>{' '}
              · {row.parserVersion}
              <br />
              <code>{row.rawHash}</code>
            </p>
          ))}
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              const reason = String(
                new FormData(event.currentTarget).get('reviewReason') ?? '',
              ).trim()
              if (!reason || busy) return
              setBusy(true)
              setError(null)
              try {
                await services.approve(runId, preview.digest, reason)
              } catch {
                setError(
                  '초기 환율 검토를 반영하지 못했습니다. 자료와 이용 조건을 다시 확인해 주세요.',
                )
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              <input type="checkbox" required />
              원문·제공자·통화 방향·관측일·이용 조건을 확인했습니다.
            </label>
            <label>
              초기 환율 검토 사유
              <input name="reviewReason" required maxLength={500} />
            </label>
            <button type="submit" disabled={busy}>
              초기 환율 검토 반영
            </button>
          </form>
        </>
      )}
    </details>
  )
}
