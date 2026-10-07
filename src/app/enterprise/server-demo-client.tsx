'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SyntheticServerBootstrap } from '@/application/enterprise/dtos/synthetic-server'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type {
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
import { ServerMeasurementPanel } from '@/presentation/enterprise/server-measurement-panel'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenTabs,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
const localSession = async () =>
  window.location.hostname === '127.0.0.1' &&
  window.location.port === (process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT ?? '3188')
    ? 'synthetic-session'
    : null
const api = new PlatformApiClient({ getToken: localSession }),
  files = new EnterprisePostFileClient({ getToken: localSession }),
  tca = new EnterpriseTcaApiClient(api, (path, body, signal) => files.download(path, body, signal)),
  measurements = new EnterpriseObservationApiClient(api)
const updateIds = (values: Readonly<Record<string, string>>) => {
  const url = new URL(window.location.href)
  for (const [key, value] of Object.entries(values)) {
    url.searchParams.set(key, value)
    sessionStorage.setItem(`enterprise-server-ref:${key}`, value)
  }
  window.history.replaceState(window.history.state, '', url)
}
/** localhost 전용 합성 세션입니다. 운영 Next API의 인증·고객 보류 설정은 변경하지 않습니다. */
export function ServerDemoClient({
  embedded = false,
  initialScreen = 'TC 고정',
}: { embedded?: boolean; initialScreen?: string } = {}) {
  const [bootstrap, setBootstrap] = useState<SyntheticServerBootstrap | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [screen, setScreen] = useState(initialScreen),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [file, setFile] = useState<ExportedFile | null>(null),
    [imported, setImported] = useState<MeasurementImportViewDto | null>(null),
    [dataset, setDataset] = useState<MeasurementDatasetViewDto | null>(null),
    [economic, setEconomic] = useState<ObservationViewDto | null>(null)
  const lastWork = useRef<((signal: AbortSignal) => Promise<unknown>) | null>(null)
  const running = useRef(false),
    controller = useRef<AbortController | null>(null),
    commands = useRef(new Map<string, { body: string; key: string }>())
  const commandKey = (name: string, input: unknown) => {
    const body = JSON.stringify(input),
      previous = commands.current.get(name)
    if (previous?.body === body) return previous.key
    const key = crypto.randomUUID()
    commands.current.set(name, { body, key })
    return key
  }
  const task = useCallback(async <T,>(work: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (running.current) throw new Error('요청을 처리 중입니다.')
    lastWork.current = work
    running.current = true
    setBusy(true)
    setError('')
    setFile(null)
    const abort = new AbortController()
    controller.current = abort
    try {
      const result = await work(abort.signal)
      abort.signal.throwIfAborted()
      return result
    } catch (e) {
      if (!abort.signal.aborted) {
        setView(null)
        setPreview(null)
        setDataset(null)
        setImported(null)
        setEconomic(null)
        setFile(null)
        setError(
          e instanceof PlatformApiError
            ? `${e.code} · HTTP ${e.status} · 요청 ${e.requestId ?? '없음'} · 입력을 보존했습니다. 현재 권한을 다시 확인한 뒤 재시도해 주세요.`
            : e instanceof Error
              ? e.message
              : '서버 요청 실패',
        )
      }
      throw e
    } finally {
      if (controller.current === abort) {
        running.current = false
        if (!abort.signal.aborted) setBusy(false)
      }
    }
  }, [])
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      void task(async (signal) => {
        if ((await localSession()) === null)
          throw new Error('이 합성 검증 공간은 지정한 전용 localhost 시험 서버에서 실행합니다.')
        const response = await fetch('/__ui-fixture/bootstrap', { signal, cache: 'no-store' })
        if (!response.ok) throw new Error('합성 서버 fixture가 준비되지 않았습니다.')
        const data = (await response.json()) as SyntheticServerBootstrap
        signal.throwIfAborted()
        setBootstrap(data)
        const query = new URL(window.location.href).searchParams,
          scope = data.scenario.tca
        if (query.get('tcaRun') ?? sessionStorage.getItem('enterprise-server-ref:tcaRun'))
          setView(
            await tca.read(
              scope,
              (query.get('tcaRun') ?? sessionStorage.getItem('enterprise-server-ref:tcaRun'))!,
              signal,
            ),
          )
        if (query.get('importId') ?? sessionStorage.getItem('enterprise-server-ref:importId'))
          setImported(
            await measurements.readImport(
              scope,
              (query.get('importId') ?? sessionStorage.getItem('enterprise-server-ref:importId'))!,
              signal,
            ),
          )
        if (
          query.get('datasetRevision') ??
          sessionStorage.getItem('enterprise-server-ref:datasetRevision')
        )
          setDataset(
            await measurements.readDataset(
              scope,
              (query.get('datasetRevision') ??
                sessionStorage.getItem('enterprise-server-ref:datasetRevision'))!,
              signal,
            ),
          )
        if (query.get('economicRun') ?? sessionStorage.getItem('enterprise-server-ref:economicRun'))
          setEconomic(
            await measurements.readEconomic(
              scope,
              (query.get('economicRun') ??
                sessionStorage.getItem('enterprise-server-ref:economicRun'))!,
              signal,
            ),
          )
      }).catch(() => {})
    })
    return () => {
      active = false
      controller.current?.abort()
      running.current = false
    }
  }, [task])
  const scope = bootstrap?.scenario.tca
  const content = (
    <div className={styles.stack}>
      {!embedded && <h1>합성 서버 검토 공간</h1>}
      <ScreenNotice title="전용 로컬 HTTP·격리 DB">
        기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk
        로그인·운영 DB 검증은 포함하지 않습니다.
      </ScreenNotice>
      <ScreenLink href="/enterprise/demo">11개 합성 시연 화면 열기</ScreenLink>
      {error && (
        <div>
          <p role="alert" className={styles.error}>
            {error}
          </p>
          <ScreenAction
            unavailable={busy}
            onClick={() => {
              if (lastWork.current) void task(lastWork.current).catch(() => {})
            }}
          >
            같은 서버 요청 재시도
          </ScreenAction>
        </div>
      )}
      {busy && <p role="status">서버에서 현재 권한·고정 입력을 확인 중입니다.</p>}
      <ScreenTabs
        labels={['TC 고정', '실적·경제성']}
        current={screen}
        onChange={(next) => {
          if (!busy) setScreen(next)
        }}
      />
      {bootstrap && scope && screen === 'TC 고정' && (
        <ServerTcaPanel
          initial={bootstrap.scenario}
          view={view}
          file={file}
          busy={busy}
          preview={preview}
          actions={{
            invalidatePreview: () => setPreview(null),
            preview: (scenario) =>
              task(async (signal) => {
                setPreview(null)
                const fresh = await tca.preview(scope, scenario, signal)
                setPreview(fresh)
              }),
            freeze: (scenario, document) =>
              task(async (signal) => {
                const body = { scenario, previewFingerprint: document.fingerprint },
                  saved = await tca.freeze(scope, body, commandKey('tca-freeze', body), signal)
                updateIds({ tcaRun: saved.id })
                setView(await tca.read(scope, saved.id, signal))
              }),
            read: (runId) =>
              task(async (signal) => {
                setView(null)
                const fresh = await tca.read(scope, runId, signal)
                setView(fresh)
                updateIds({ tcaRun: fresh.runId })
              }),
            exportCsv: (projection) =>
              task(async (signal) => {
                if (!view) throw new Error('고정 실행을 조회해 주세요.')
                const received = await tca.exportCsv(
                  scope,
                  view.runId,
                  view.fingerprint,
                  projection,
                  signal,
                )
                setFile(received)
                const blob = new Blob([received.content], { type: received.mimeType }),
                  url = URL.createObjectURL(blob),
                  anchor = document.createElement('a')
                anchor.href = url
                anchor.download = received.fileName
                anchor.click()
                URL.revokeObjectURL(url)
              }),
          }}
        />
      )}
      {bootstrap && scope && screen === '실적·경제성' && (
        <ServerMeasurementPanel
          initialText={bootstrap.measurement.sourceText}
          initialCohortId={
            dataset?.revision.cohort.cohortId ?? bootstrap.measurement.fields.cohort.cohortId
          }
          imported={imported}
          dataset={dataset}
          economic={economic}
          busy={busy}
          actions={{
            invalidateImport: () => {
              setImported(null)
              setEconomic(null)
            },
            preview: (text, cohortId) =>
              task(async (signal) => {
                const input = {
                  ...bootstrap.measurement,
                  sourceText: text,
                  fields: {
                    ...bootstrap.measurement.fields,
                    cohort: { ...bootstrap.measurement.fields.cohort, cohortId },
                  },
                }
                setImported(null)
                setEconomic(null)
                const fresh = await measurements.previewMeasurement(
                  scope,
                  input,
                  commandKey('measurement-preview', input),
                  signal,
                )
                setImported(fresh)
                updateIds({ importId: fresh.import.id })
              }),
            validate: () =>
              task(async (signal) => {
                if (!imported) throw new Error('import를 먼저 조회해 주세요.')
                const input = {
                  expectedGeneration: imported.import.generation,
                  mappingRevisionId: imported.import.mappingRevisionId,
                }
                await measurements.validateMeasurement(
                  scope,
                  imported.import.id,
                  input,
                  commandKey('measurement-validate', { id: imported.import.id, ...input }),
                  signal,
                )
                setImported(await measurements.readImport(scope, imported.import.id, signal))
              }),
            confirm: () =>
              task(async (signal) => {
                if (!imported?.import.validationHash) throw new Error('서버 검증이 필요합니다.')
                const input = {
                  expectedImportGeneration: imported.import.generation,
                  validationHash: imported.import.validationHash,
                  expectedRevisionId: dataset?.revision.id ?? null,
                  expectedGeneration: dataset?.generation ?? 0,
                  ...(dataset ? { datasetId: dataset.revision.entityId } : {}),
                }
                const saved = await measurements.confirmMeasurement(
                  scope,
                  imported.import.id,
                  input,
                  commandKey('measurement-confirm', { id: imported.import.id, ...input }),
                  signal,
                )
                updateIds({ datasetRevision: saved.revision.id })
                setDataset(await measurements.readDataset(scope, saved.revision.id, signal))
                setImported(await measurements.readImport(scope, imported.import.id, signal))
                setEconomic(null)
              }),
            reject: () =>
              task(async (signal) => {
                if (!imported) throw new Error('import가 필요합니다.')
                await measurements.rejectMeasurement(
                  scope,
                  imported.import.id,
                  imported.import.generation,
                  commandKey('measurement-reject', {
                    id: imported.import.id,
                    generation: imported.import.generation,
                  }),
                  signal,
                )
                setImported(await measurements.readImport(scope, imported.import.id, signal))
              }),
            read: () =>
              task(async (signal) => {
                if (!dataset) throw new Error('확정 실적이 필요합니다.')
                const id = dataset.revision.id
                setDataset(null)
                setDataset(await measurements.readDataset(scope, id, signal))
              }),
            economic: (investment) =>
              task(async (signal) => {
                if (!dataset) throw new Error('확정 실적이 필요합니다.')
                const input = {
                  serviceId: bootstrap.serviceId,
                  costLedgerRevisionId: bootstrap.costLedgerRevisionId,
                  outcomeDatasetRevisionId: dataset.revision.id,
                  valueRevisionIds: bootstrap.valueRevisionIds,
                  investmentAssumption: investment.trim() || null,
                }
                setEconomic(null)
                const saved = await measurements.evaluateEconomic(
                  scope,
                  input,
                  commandKey('economic', input),
                  signal,
                )
                setEconomic(await measurements.readEconomic(scope, saved.id, signal))
                updateIds({ economicRun: saved.id })
              }),
          }}
        />
      )}
    </div>
  )
  if (embedded) return content
  return (
    <EnterpriseShell
      dto={{
        title: '합성 서버 검토 공간',
        periodLabel: '고정 원장 · 실적 · 현재 권한',
        dataMode: 'demo',
        actions: { freeze: { reason: '각 검토의 서버 저장 버튼을 이용합니다.' } },
      }}
      tabs={[]}
    >
      {content}
    </EnterpriseShell>
  )
}
