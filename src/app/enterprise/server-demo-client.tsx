'use client'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { SyntheticServerBootstrap } from '@/application/enterprise/dtos/synthetic-server'
import type { MeasurementKind } from '@/domain/enterprise/measurement-dataset'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import { SyntheticMeasurementPlan } from '@/presentation/enterprise/synthetic-measurement-plan'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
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
import {
  ServerTcaPanel,
  type ServerTcaFileReference,
} from '@/presentation/enterprise/server-tca-panel'
import { ServerBillingScopePanel } from './server/server-billing-scope-panel'
import { localSyntheticToken } from './server/server-workspace-session'
import { ServerMeasurementPanel } from '@/presentation/enterprise/server-measurement-panel'
import { ScreenAction, ScreenLink, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from '@/presentation/enterprise/screens.module.css'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
const localSession = localSyntheticToken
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
  const tabPanelId = useId()
  const tabLabels = ['TC 고정', '실적·경제성']
  const [bootstrap, setBootstrap] = useState<SyntheticServerBootstrap | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [screen, setScreen] = useState(initialScreen),
    [measurementKind, setMeasurementKind] = useState<MeasurementKind>('outcome'),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [file, setFile] = useState<ExportedFile | null>(null),
    [fileReference, setFileReference] = useState<ServerTcaFileReference | null>(null),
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
        const savedView =
          query.get('reviewView') ?? sessionStorage.getItem('enterprise-server-view')
        if (savedView === 'TC 고정' || savedView === '실적·경제성') setScreen(savedView)
        const savedKind =
          query.get('measurementKind') ?? sessionStorage.getItem('enterprise-server-kind')
        if (savedKind === 'outcome' || savedKind === 'labor' || savedKind === 'quality')
          setMeasurementKind(savedKind)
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
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => {
              if (lastWork.current) void task(lastWork.current).catch(() => {})
            }}
          >
            같은 서버 요청 재시도
          </ScreenAction>
        </div>
      )}
      <ServerCommandRecovery
        error={error}
        busy={busy}
        onRead={() => {
          const query = new URL(window.location.href).searchParams
          const id =
            query.get('datasetRevision') ??
            sessionStorage.getItem('enterprise-server-ref:datasetRevision')
          if (scope && id)
            void task(async (signal) =>
              setDataset(await measurements.readDataset(scope, id, signal)),
            ).catch(() => {})
        }}
        onRetry={() => {
          if (lastWork.current) void task(lastWork.current).catch(() => {})
        }}
      />
      {busy && <p role="status">서버에서 현재 권한·고정 입력을 확인 중입니다.</p>}
      <PlatformTabs
        label="서버 검토"
        items={tabLabels.map((label, index) => ({ id: String(index), label }))}
        selected={String(tabLabels.indexOf(screen))}
        panelId={tabPanelId}
        onSelect={(index) => {
          if (!busy) {
            const next = tabLabels[Number(index)]!
            setScreen(next)
            const url = new URL(window.location.href)
            url.searchParams.set('reviewView', next)
            window.history.replaceState(window.history.state, '', url)
            sessionStorage.setItem('enterprise-server-view', next)
          }
        }}
      />
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={`${tabPanelId}-${tabLabels.indexOf(screen)}`}
        className={styles.stack}
      >
        {bootstrap && scope && screen === 'TC 고정' && (
          <ServerTcaPanel
            initial={bootstrap.scenario}
            outcomeContext={bootstrap.measurement.fields}
            view={view}
            file={file}
            fileReference={fileReference}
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
                  setFileReference({ runId: view.runId, fingerprint: view.fingerprint, projection })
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
        {bootstrap && scope && screen === '실적·경제성' && <ServerBillingScopePanel />}
        {bootstrap && scope && screen === '실적·경제성' && (
          <SyntheticMeasurementPlan scope={scope} serviceId={bootstrap.serviceId} />
        )}
        {bootstrap && scope && screen === '실적·경제성' && (
          <ServerMeasurementPanel
            initialKind={measurementKind}
            examples={measurementExamples(bootstrap)}
            initialText={measurementExamples(bootstrap)[measurementKind]}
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
              selectKind: (kind) => {
                setMeasurementKind(kind)
                setImported(null)
                setDataset(null)
                setEconomic(null)
                const url = new URL(window.location.href)
                url.searchParams.set('measurementKind', kind)
                for (const name of ['importId', 'datasetRevision', 'economicRun']) {
                  const current =
                    url.searchParams.get(name) ??
                    sessionStorage.getItem(`enterprise-server-ref:${name}`)
                  if (current)
                    sessionStorage.setItem(
                      `enterprise-server-ref:${measurementKind}-${name}`,
                      current,
                    )
                  const next = sessionStorage.getItem(`enterprise-server-ref:${kind}-${name}`)
                  if (next) {
                    url.searchParams.set(name, next)
                    sessionStorage.setItem(`enterprise-server-ref:${name}`, next)
                  } else {
                    url.searchParams.delete(name)
                    sessionStorage.removeItem(`enterprise-server-ref:${name}`)
                  }
                }
                window.history.replaceState(window.history.state, '', url)
                sessionStorage.setItem('enterprise-server-kind', kind)
                void task(async (signal) => {
                  const importId = url.searchParams.get('importId'),
                    datasetId = url.searchParams.get('datasetRevision'),
                    economicId = url.searchParams.get('economicRun')
                  if (importId) setImported(await measurements.readImport(scope, importId, signal))
                  if (datasetId)
                    setDataset(await measurements.readDataset(scope, datasetId, signal))
                  if (economicId)
                    setEconomic(await measurements.readEconomic(scope, economicId, signal))
                }).catch(() => {})
              },
              preview: (text, cohortId, kind) =>
                task(async (signal) => {
                  const input = {
                    ...bootstrap.measurement,
                    sourceText: text,
                    fields: {
                      ...bootstrap.measurement.fields,
                      measurementKind: kind,
                      unit: kind === 'labor' ? 'person_minute' : bootstrap.measurement.fields.unit,
                      cohort: {
                        ...bootstrap.measurement.fields.cohort,
                        cohortId,
                        expectedPopulationCount:
                          kind === 'outcome'
                            ? bootstrap.measurement.fields.cohort.expectedPopulationCount
                            : null,
                      },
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
                  updateIds({ importId: fresh.import.id, [kind + '-importId']: fresh.import.id })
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
                  updateIds({
                    datasetRevision: saved.revision.id,
                    [saved.revision.measurementKind + '-datasetRevision']: saved.revision.id,
                  })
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
                  updateIds({
                    economicRun: saved.id,
                    [dataset.revision.measurementKind + '-economicRun']: saved.id,
                  })
                }),
            }}
          />
        )}
      </div>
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

/** 동일 업무·정의·기간의 명시적 합성 예시이며 고객 관측으로 바꾸지 않는다. */
function measurementExamples(
  b: SyntheticServerBootstrap,
): Readonly<Record<MeasurementKind, string>> {
  const fields = b.measurement.fields
  const common = {
    serviceId: fields.serviceId,
    definitionRevisionId: fields.definitionRevisionId,
    populationId: fields.populationId,
    period: fields.period,
    occurredAt: fields.period.start,
  }
  const labor: EnterpriseMeasurement[] = [
    {
      ...common,
      sourceRecordKey: 'synthetic-baseline-labor',
      kind: 'labor',
      phase: 'baseline',
      roleId: 'operator',
      economicEventId: 'synthetic-baseline-labor',
      value: { status: 'known', quantity: '1200', unit: 'person_minute' },
    },
    {
      ...common,
      sourceRecordKey: 'synthetic-alternative-labor',
      kind: 'labor',
      phase: 'alternative',
      roleId: 'operator',
      economicEventId: 'synthetic-alternative-labor',
      value: { status: 'known', quantity: '1000', unit: 'person_minute' },
    },
  ]
  const quality: EnterpriseMeasurement[] = [
    {
      ...common,
      sourceRecordKey: 'synthetic-quality',
      kind: 'quality',
      evaluationStage: 'joint_quality_slo',
      populationCount: '100',
      eligibleCount: '100',
      missingCount: '0',
      qualityPassedCount: '90',
      sloPassedCount: '90',
      jointPassedCount: '80',
      jointBasis: 'assumed_joint',
      sampleMethod: 'synthetic_sample',
    },
  ]
  return {
    outcome: b.measurement.sourceText,
    labor: JSON.stringify(labor, null, 2),
    quality: JSON.stringify(quality, null, 2),
  }
}
