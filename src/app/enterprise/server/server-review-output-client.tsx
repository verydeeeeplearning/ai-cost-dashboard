'use client'
import { Decimal } from '@/domain/value-objects/decimal'
import { useEffect, useState } from 'react'
import type { EnterpriseReviewReportRequest } from '@/application/enterprise/ports/enterprise-review-reader'
import type {
  EnterpriseReviewExportReceipt,
  EnterpriseReviewArtifactFormat,
} from '@/application/enterprise/ports/enterprise-review-export'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import { EnterpriseReviewExportApiClient } from '@/infrastructure/api-client/enterprise-review-export-api-client'
import { FrozenServerReviewReport } from '@/presentation/enterprise/frozen-server-review-report'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { ServerReviewSharePanel } from './server-review-share-client'
import {
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/review-output.module.css'
export type ReviewOutputTarget = Omit<EnterpriseReviewReportRequest, 'projection'>
const api = new EnterpriseReviewExportApiClient({ getToken: localSyntheticToken })
function referenceKey(t: ReviewOutputTarget) {
  return `enterprise-review-output:${t.scope.organizationId}:${t.scope.dataMode}:${t.kind}:${t.runId}`
}
function reviewHref(t: ReviewOutputTarget, receipt?: EnterpriseReviewExportReceipt | null) {
  const q = new URLSearchParams({
    organizationId: t.scope.organizationId,
    kind: t.kind,
    runId: t.runId,
    fingerprint: t.expectedFingerprint,
  })
  if (receipt) q.set('exportId', receipt.id)
  return `/enterprise/synthetic-server/review-output?${q}`
}
function returnHref(r: EnterpriseReviewExportReceipt) {
  const position = r.returnPosition
  const q = new URLSearchParams({
    organizationId: position.scope.organizationId,
    kind: position.selection.kind,
    runId: position.selection.runId,
    fingerprint: r.fixed.fingerprint,
    exportId: r.id,
    returnFilter: JSON.stringify(position.filter),
    returnPeriod: JSON.stringify(position.period),
  })
  return `${position.path}?${q}`
}
export function ServerReviewOutputPanel({ target: t }: { readonly target: ReviewOutputTarget }) {
  const [report, setReport] = useState<EnterpriseReviewReport | null>(null),
    [receipt, setReceipt] = useState<EnterpriseReviewExportReceipt | null>(null)
  const [projection, setProjection] = useState<'full' | 'restricted'>('full'),
    [format, setFormat] = useState<EnterpriseReviewArtifactFormat>('pdf')
  const [confirm, setConfirm] = useState(false),
    [downloaded, setDownloaded] = useState('')
  const command = useServerCommand(() => {
    setReport(null)
    setReceipt(null)
    setDownloaded('')
  })
  const currentReceipt = () =>
    new URL(window.location.href).searchParams.get('exportId') ??
    sessionStorage.getItem(referenceKey(t))
  const remember = (r: EnterpriseReviewExportReceipt) => {
    sessionStorage.setItem(referenceKey(t), r.id)
    const url = new URL(window.location.href)
    url.searchParams.set('exportId', r.id)
    window.history.replaceState(window.history.state, '', url)
  }
  const load = async (signal: AbortSignal) => {
    const savedId = currentReceipt()
    const r = savedId ? await api.receipt(t.scope, savedId, signal) : null
    if (
      r &&
      (r.fixed.kind !== t.kind ||
        r.fixed.runId !== t.runId ||
        r.fixed.fingerprint !== t.expectedFingerprint)
    )
      throw new Error('저장 출력과 고정 검토 대상이 다릅니다.')
    const value = await api.report(
      {
        ...t,
        projection: r?.outputPolicy.projection ?? projection,
        ...(r
          ? {
              returnPath: r.returnPosition.path,
              returnFilter: r.returnPosition.filter,
              returnPeriod: r.returnPosition.period,
            }
          : {}),
      },
      signal,
    )
    signal.throwIfAborted()
    setReport(value)
    setReceipt(r)
    if (r) {
      setProjection(r.outputPolicy.projection)
      setFormat(r.artifactFormat)
    }
  }
  useServerInitialLoad(load, command.run)
  const create = () =>
    void command.run(async (signal) => {
      const ref = `${referenceKey(t)}:command:${t.expectedFingerprint}:${projection}:${format}`
      const prior = sessionStorage.getItem(ref)
      const keys: { logicalCommandId: string; httpKey: string } = prior
        ? JSON.parse(prior)
        : { logicalCommandId: crypto.randomUUID(), httpKey: crypto.randomUUID() }
      sessionStorage.setItem(ref, JSON.stringify(keys))
      const r = await api.create(
        t.scope,
        {
          kind: t.kind,
          runId: t.runId,
          expectedFingerprint: t.expectedFingerprint,
          logicalCommandId: keys.logicalCommandId,
          projection,
          artifactFormat: format,
          ...(t.returnPath ? { returnPath: t.returnPath } : {}),
          ...(t.returnFilter ? { returnFilter: t.returnFilter } : {}),
          ...(t.returnPeriod ? { returnPeriod: t.returnPeriod } : {}),
        },
        keys.httpKey,
        signal,
      )
      signal.throwIfAborted()
      remember(r)
      setReceipt(r)
      setDownloaded('')
      const value = await api.report(
        {
          ...t,
          projection: r.outputPolicy.projection,
          returnPath: r.returnPosition.path,
          returnFilter: r.returnPosition.filter,
          returnPeriod: r.returnPosition.period,
        },
        signal,
      )
      signal.throwIfAborted()
      setReport(value)
    })
  const download = () =>
    void command.run(async (signal) => {
      const savedId = currentReceipt()
      if (!savedId) return
      const r = await api.receipt(t.scope, savedId, signal)
      const file = await api.download(t.scope, r, signal)
      signal.throwIfAborted()
      const value = await api.report(
        {
          ...t,
          projection: r.outputPolicy.projection,
          returnPath: r.returnPosition.path,
          returnFilter: r.returnPosition.filter,
          returnPeriod: r.returnPosition.period,
        },
        signal,
      )
      signal.throwIfAborted()
      setReceipt(r)
      setReport(value)
      const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mimeType })),
        anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDownloaded(`${file.fileName} · SHA-256 ${file.contentHash}`)
    })
  return (
    <ScreenPanel title="서버 고정 검토 출력 · P01">
      <div className={styles.content}>
        <ScreenNotice title="합성 자료 · 서버 저장 출력">
          고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는
          별도입니다.
        </ScreenNotice>
        {command.error && <p role="alert">{command.error}</p>}
        <div className={styles.controls}>
          <label>
            출력 범위
            <select
              aria-label="출력 범위"
              value={projection}
              disabled={command.busy}
              onChange={(e) => setProjection(e.target.value as 'full' | 'restricted')}
            >
              <option value="full">전체 고정 문서</option>
              <option value="restricted">제한 메타정보</option>
            </select>
          </label>
          <label>
            파일 형식
            <select
              aria-label="파일 형식"
              value={format}
              disabled={command.busy}
              onChange={(e) => setFormat(e.target.value as EnterpriseReviewArtifactFormat)}
            >
              <option value="pdf">PDF</option>
              <option value="csv">CSV</option>
            </select>
          </label>
          <ScreenAction unavailable={command.busy} onClick={() => setConfirm(true)}>
            고정 출력 저장
          </ScreenAction>
          <ScreenAction unavailable={command.busy} onClick={() => void command.run(load)}>
            현재 권한으로 출력 다시 조회
          </ScreenAction>
          <ScreenAction unavailable={command.busy || !receipt} onClick={download}>
            저장 원본 다운로드
          </ScreenAction>
          {command.error && (
            <ScreenAction unavailable={command.busy} onClick={command.retry}>
              같은 요청 다시 시도
            </ScreenAction>
          )}
        </div>
        {command.busy && <p role="status">현재 권한·고정 문서 확인 중</p>}
        {downloaded && (
          <p role="status" data-testid="download-verified">
            {downloaded}
          </p>
        )}
        {report && (
          <FrozenServerReviewReport
            report={report}
            receipt={receipt}
            humanHoursByRole={
              report.document?.format === 'ai-cost-dashboard/portfolio-evaluation'
                ? Object.fromEntries(
                    Object.entries(report.document.result.humanMinutesByRole).map(
                      ([role, minutes]) => [
                        role,
                        minutes === null
                          ? null
                          : Decimal.parse(minutes).dividedBy(Decimal.parse('60')).toString(),
                      ],
                    ),
                  )
                : {}
            }
          />
        )}
        <ScreenLink href={reviewHref(t, receipt)}>P01 고정 출력 페이지</ScreenLink>
        {receipt && (
          <ScreenLink href={returnHref(receipt)}>저장 당시 검토 위치로 돌아가기</ScreenLink>
        )}
        {receipt && <ServerReviewSharePanel key={receipt.id} scope={t.scope} receipt={receipt} />}
        <ScreenDialog open={confirm} title="고정 출력 저장 확인" onCancel={() => setConfirm(false)}>
          <p>
            {projection === 'full' ? '전체 고정 문서' : '제한 메타정보'} · {format.toUpperCase()}를
            현재 권한으로 저장합니다.
          </p>
          <ScreenAction onClick={() => setConfirm(false)}>출력 저장 취소</ScreenAction>
          <ScreenAction
            unavailable={command.busy}
            onClick={() => {
              setConfirm(false)
              create()
            }}
          >
            출력 저장 확인
          </ScreenAction>
        </ScreenDialog>
      </div>
    </ScreenPanel>
  )
}
/** 전용 localhost 합성 fixture에서만 초기 고정 ID를 읽는다. 고객 인증·공통 API 조립은 별도다. */
export function ServerReviewOutputClient() {
  const [target, setTarget] = useState<ReviewOutputTarget | null>(null),
    [error, setError] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    let active = true
    queueMicrotask(() => {
      if (!active) return
      void (async () => {
        try {
          if (!(await localSyntheticToken()))
            throw new Error('전용 localhost 합성 서버가 필요합니다.')
          const q = new URL(window.location.href).searchParams
          let t: ReviewOutputTarget
          if (q.has('runId') && q.has('organizationId') && q.has('fingerprint') && q.has('kind')) {
            const kind = q.get('kind')!
            if (!['portfolio', 'decision', 'tca', 'economic'].includes(kind))
              throw new Error('고정 보고 종류가 유효하지 않습니다.')
            t = {
              scope: { organizationId: q.get('organizationId')!, dataMode: 'demo' },
              kind: kind as ReviewOutputTarget['kind'],
              runId: q.get('runId')!,
              expectedFingerprint: q.get('fingerprint')!,
              returnPath: '/enterprise/synthetic-server/screens/reviews',
              ...(q.has('returnFilter')
                ? { returnFilter: JSON.parse(q.get('returnFilter')!) }
                : {}),
              ...(q.has('returnPeriod')
                ? { returnPeriod: JSON.parse(q.get('returnPeriod')!) }
                : {}),
            }
          } else {
            const r = await fetch('/__ui-fixture/review-target', {
              cache: 'no-store',
              signal: abort.signal,
            })
            if (!r.ok) throw new Error('서버 고정 출력 참조가 준비되지 않았습니다.')
            t = await r.json()
          }
          abort.signal.throwIfAborted()
          setTarget(t)
        } catch (e) {
          if (!abort.signal.aborted)
            setError(e instanceof Error ? e.message : '고정 출력 조회 실패')
        }
      })()
    })
    return () => {
      active = false
      abort.abort()
    }
  }, [])
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {target ? (
        <ServerReviewOutputPanel key={target.runId} target={target} />
      ) : (
        !error && <p role="status">고정 출력 참조 확인 중</p>
      )}
    </>
  )
}
