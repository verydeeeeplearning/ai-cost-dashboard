'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ExportedFile } from '@/application/ports/result-exporter'
import type { EnterprisePostDownload } from '@/infrastructure/api-client/enterprise-tca-api-client'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { TcaEvidenceBindingManifest } from '@/application/tca/documents'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import {
  EnterpriseTcaLineageApiClient,
  type TcaLineageSnapshot,
  type TcaLineageEvidence,
} from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { TcaLineageDrawer } from '@/presentation/enterprise/tca-lineage-drawer'
import { formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import styles from '@/presentation/enterprise/screens.module.css'
export interface ServerTcaLineagePanelProps {
  readonly scope: EnterpriseScopeDto
  readonly initialRunId?: string
  readonly api: PlatformApiClient
  readonly download?: EnterprisePostDownload
  readonly onProjection?: (view: TcaEvaluationView | null) => void
}
/** common 조립은 onProjection으로 기존 금액/CSV도 함께 무효화해야 한다. */
export function ServerTcaLineagePanel(props: ServerTcaLineagePanelProps) {
  return (
    <LineagePanel
      key={`${props.scope.organizationId}:${props.scope.dataMode}:${props.initialRunId ?? ''}`}
      {...props}
    />
  )
}
function LineagePanel({
  scope,
  initialRunId,
  api,
  download,
  onProjection,
}: ServerTcaLineagePanelProps) {
  const client = useMemo(() => new EnterpriseTcaLineageApiClient(api, download), [api, download]),
    [runId, setRunId] = useState(initialRunId ?? ''),
    [snapshot, setSnapshot] = useState<TcaLineageSnapshot | null>(null),
    [source, setSource] = useState<TcaLineageEvidence | null>(null),
    [csvFile, setCsvFile] = useState<ExportedFile | null>(null),
    [target, setTarget] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null),
    input = useRef<HTMLInputElement>(null),
    buttons = useRef(new Map<string, HTMLButtonElement>()),
    returnFocus = useRef<string | null>(null),
    projection = useRef(onProjection)
  useEffect(() => {
    projection.current = onProjection
  }, [onProjection])
  useEffect(
    () => () => {
      controller.current?.abort()
    },
    [],
  )
  useEffect(() => {
    const restore = returnFocus.current
    if (busy || target !== null || restore === null) return
    returnFocus.current = null
    const active = document.activeElement
    if (active && active !== document.body && !active.closest('dialog')) return
    ;(buttons.current.get(restore) ?? input.current)?.focus({ preventScroll: true })
  }, [busy, target])
  const referenceKey = `enterprise-tca-lineage-run:${scope.organizationId}:${scope.dataMode}`
  useEffect(() => {
    const saved = sessionStorage.getItem(referenceKey)
    // 부모가 조회한 ID와 이전에 근거를 확인한 ID가 같을 때만 복원합니다.
    // 새로 고정한 실행은 사용자가 근거 조회를 요청해야 합니다.
    if (!saved || (initialRunId && initialRunId !== saved)) return
    const pending = new AbortController()
    let active = true
    async function restore() {
      await Promise.resolve()
      if (!active || controller.current) return
      controller.current = pending
      setRunId(saved!)
      setBusy(true)
      setSnapshot(null)
      setSource(null)
      setCsvFile(null)
      // 부모가 이미 조회한 실행을 복원할 때는 새 미리보기를 지우지 않습니다.
      if (!initialRunId) projection.current?.(null)
      try {
        const value = await client.read(scope, saved!, pending.signal)
        pending.signal.throwIfAborted()
        if (!active) return
        setSnapshot(value)
        if (!initialRunId || value.view.access !== 'available') projection.current?.(value.view)
      } catch (e) {
        if (active && !pending.signal.aborted) {
          setSnapshot(null)
          setError(e instanceof Error ? e.message : '고정 근거를 조회하지 못했습니다.')
          projection.current?.(null)
        }
      } finally {
        if (controller.current === pending) {
          controller.current = null
          setBusy(false)
        }
      }
    }
    void restore()
    return () => {
      active = false
      pending.abort()
    }
  }, [client, initialRunId, referenceKey, scope])
  async function request(
    kind: 'read' | 'drawer' | 'source' | 'csv-full' | 'csv-restricted',
    nextTarget?: string,
    binding?: TcaEvidenceBindingManifest,
  ) {
    if (controller.current) return
    const previous = snapshot,
      pending = new AbortController()
    controller.current = pending
    setBusy(true)
    setError(null)
    setSnapshot(null)
    setSource(null)
    setCsvFile(null)
    projection.current?.(null)
    if (nextTarget) setTarget(nextTarget)
    try {
      const exported =
        previous && (kind === 'csv-full' || kind === 'csv-restricted')
          ? await client.exportCsv(
              scope,
              previous,
              kind === 'csv-full' ? 'full' : 'restricted',
              pending.signal,
            )
          : null
      const reply =
        kind === 'source' && previous && binding
          ? await client.readEvidence(scope, previous, binding, pending.signal)
          : null
      const value =
        exported?.snapshot ??
        reply?.snapshot ??
        (await client.read(scope, previous?.view.runId ?? runId, pending.signal))
      pending.signal.throwIfAborted()
      if (
        nextTarget &&
        !['total', 'unit-cost', 'unallocated'].includes(nextTarget) &&
        value.view.document &&
        !value.view.document.result.rows.some((r) => r.lineRevisionId === nextTarget)
      )
        throw new Error('선택한 고정 비용 행을 확인하지 못했습니다.')
      sessionStorage.setItem(referenceKey, value.view.runId)
      setSnapshot(value)
      setSource(reply)
      projection.current?.(value.view)
      if (exported?.file) {
        pending.signal.throwIfAborted()
        const url = URL.createObjectURL(
          new Blob([exported.file.content], { type: exported.file.mimeType }),
        )
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = exported.file.fileName
        document.body.appendChild(anchor)
        try {
          anchor.click()
          setCsvFile(exported.file)
        } finally {
          anchor.remove()
          URL.revokeObjectURL(url)
        }
      }
    } catch (e) {
      if (!pending.signal.aborted) {
        setError(e instanceof Error ? e.message : '고정 근거를 조회하지 못했습니다.')
        setSnapshot(null)
        setSource(null)
        setCsvFile(null)
        projection.current?.(null)
      }
    } finally {
      if (controller.current === pending) {
        controller.current = null
        setBusy(false)
      }
    }
  }
  function close() {
    // 창을 닫아도 진행 중인 현재 권리 조회는 마쳐야 안전하게 이전 고정 표시를 복구합니다.
    returnFocus.current = target
    setTarget(null)
    setSource(null)
  }
  const view = snapshot?.view,
    doc = view?.document
  function amount(id: string, label: string) {
    return (
      <button
        className={styles.button}
        type="button"
        disabled={busy}
        ref={(el) => {
          if (el) buttons.current.set(id, el)
          else buttons.current.delete(id)
        }}
        onClick={() => void request('drawer', id)}
      >
        {label}
      </button>
    )
  }
  return (
    <ScreenPanel title="저장 TC 고정 근거 추적">
      <label>
        근거 조회 TC 실행 ID{' '}
        <input
          ref={input}
          value={runId}
          onChange={(e) => {
            controller.current?.abort()
            controller.current = null
            setBusy(false)
            setRunId(e.target.value)
            setSnapshot(null)
            setSource(null)
            setCsvFile(null)
            setTarget(null)
            setError(null)
            projection.current?.(null)
          }}
        />
      </label>
      <ScreenAction
        unavailable={busy || !runId.trim()}
        unavailableReason={busy ? '요청을 처리하고 있습니다.' : '고정 계산 ID를 먼저 확인하세요.'}
        onClick={() => void request('read')}
      >
        현재 권한으로 고정 TC 근거 조회
      </ScreenAction>
      {busy && target === null && <p role="status">현재 권한과 고정 원장을 조회합니다.</p>}
      {error && target === null && <p role="alert">{error}</p>}
      {view && (
        <p>
          고정 실행 {view.runId} · 고정 지문 {view.fingerprint}
        </p>
      )}
      {view?.access === 'restricted' && (
        <ScreenNotice warning title="현재 접근 제한">
          {view.restrictionCodes.join(', ')}. 금액·원문·근거를 표시할 수 없습니다.
        </ScreenNotice>
      )}
      {doc && snapshot?.ledger && (
        <>
          {doc.result.syntheticDependency && (
            <ScreenNotice title="합성 입력에 의존한 고정 계산">
              실제 고객 청구·계약·실현 절감으로 해석하지 않습니다.
            </ScreenNotice>
          )}
          <p>{amount('total', `총비용 근거 · ${formatTcaCost(doc.result.total)}`)}</p>
          <p>
            {amount('unit-cost', `유효 결과당 비용 근거 · ${formatTcaCost(doc.result.unitCost)}`)}
          </p>
          <p>{amount('unallocated', `미배분 근거 · ${formatTcaCost(doc.result.unallocated)}`)}</p>
          <ScreenTable label="현재 권한의 고정 TC 금액" headings={['고정 행', '금액 근거', '포함']}>
            {doc.result.rows.map((row) => (
              <tr key={row.lineRevisionId}>
                <th scope="row">{row.sourceLineKey}</th>
                <td>
                  {amount(
                    row.lineRevisionId,
                    `금액 근거 · ${row.sourceLineKey} · ${formatTcaCost(row.cost)}`,
                  )}
                </td>
                <td>{row.includedInTotal ? '포함' : '제외'}</td>
              </tr>
            ))}
          </ScreenTable>
        </>
      )}
      {download && view && (
        <div className={styles.actions}>
          <ScreenAction
            unavailable={busy || view.access !== 'available'}
            unavailableReason={
              busy ? '요청을 처리하고 있습니다.' : '현재 권한으로 고정 자료를 확인할 수 없습니다.'
            }
            onClick={() => void request('csv-full')}
          >
            고정 TC 전체 CSV 다운로드
          </ScreenAction>
          <ScreenAction
            unavailable={busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void request('csv-restricted')}
          >
            고정 TC 제한 메타 CSV 다운로드
          </ScreenAction>
        </div>
      )}
      {csvFile && (
        <p role="status">
          다운로드 {csvFile.fileName} · 서버가 같은 고정 지문과 현재 보고 권리를 확인했습니다.
        </p>
      )}
      <TcaLineageDrawer
        open={target !== null}
        target={target ?? 'total'}
        snapshot={snapshot}
        source={source}
        busy={busy}
        error={error}
        onSource={(b) => void request('source', target ?? 'total', b)}
        onSourceBack={() => setSource(null)}
        onClose={close}
      />
    </ScreenPanel>
  )
}
