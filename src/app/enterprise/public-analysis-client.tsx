'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionWorkloadsDto } from '@/application/use-cases/read-decision-workloads'
import { DEMO_NAVIGATION_PATHS } from '@/application/enterprise/dtos/screen-context'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import { ModelPerformanceScreen } from '@/presentation/components/model-performance-screen'
import { HardwareComparisonScreen } from '@/presentation/components/hardware-comparison-screen'
import { CatalogScreen } from '@/presentation/components/catalog-screen'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { EVIDENCE_INPUT_LABELS } from '@/presentation/copy'
import {
  decodeModelsState,
  encodeModelsState,
  type ModelsScreenState,
} from '@/presentation/view-models/models-screen-state'
import {
  decodeHardwareState,
  encodeHardwareState,
  type HardwareScreenState,
} from '@/presentation/view-models/hardware-screen-state'
import {
  createPublicAnalysisServices,
  type PublicPerformanceSource,
} from './public-analysis-services'
import styles from '@/presentation/enterprise/public-analysis.module.css'
import { PublicEciComparison } from './public-eci-comparison'

const tabs = [
  ['models', '모델 성능'],
  ['hardware', 'GPU 추론'],
  ['catalog', '공급 가격'],
] as const
type AnalysisTab = (typeof tabs)[number][0]

export function publicAnalysisHref(
  organizationId: string,
  dataMode: 'demo' | 'customer',
  search: string,
  tab: AnalysisTab,
) {
  const params = new URLSearchParams(search)
  params.set('dataMode', dataMode)
  params.set('tab', tab)
  return `/enterprise/${encodeURIComponent(organizationId)}/analysis?${params}`
}

export function PublicAnalysisClient(props: {
  readonly organizationId: string
  readonly dataMode: 'demo' | 'customer'
  readonly embedded?: boolean
  readonly onEvidenceSelection?: (selection: SupplyChainEvidenceSelection | null) => void
}) {
  return <AnalysisForOrganization key={`${props.organizationId}:${props.dataMode}`} {...props} />
}

function AnalysisForOrganization({
  organizationId,
  dataMode,
  embedded = false,
  onEvidenceSelection,
}: {
  readonly organizationId: string
  readonly dataMode: 'demo' | 'customer'
  readonly embedded?: boolean
  readonly onEvidenceSelection?: (selection: SupplyChainEvidenceSelection | null) => void
}) {
  const query = useSearchParams()
  const search = query.toString()
  const tab = tabs.find(([id]) => id === query.get('tab'))?.[0] ?? 'models'
  const source: PublicPerformanceSource =
    query.get('source') === 'artificial-analysis' ? 'artificial-analysis' : 'epoch'
  const modelsState = decodeModelsState(query.get('mp') ?? '')
  const services = useMemo(() => createPublicAnalysisServices(), [])
  const [reference, setReference] = useState<{
    scenario: ScenarioInput
    workloads: DecisionWorkloadsDto
  }>()
  const [error, setError] = useState<{ message: string; code?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [sourceResult, setSourceResult] = useState<{
    source: PublicPerformanceSource
    attempt: number
    value?: Awaited<ReturnType<typeof services.readSource>>
    error?: string
  }>()
  const [sourceAttempt, setSourceAttempt] = useState(0)
  const [hardwareAttempt, setHardwareAttempt] = useState(0)
  const currentSource =
    sourceResult?.source === source && sourceResult.attempt === sourceAttempt
      ? sourceResult
      : undefined
  const performance = currentSource?.value
  const sourceError = currentSource?.error
  useEffect(() => {
    let active = true
    void (async () => {
      const scenario = await services.initialScenario()
      if (!scenario.ok) {
        if (active) setError(scenario.error)
        return
      }
      const workloads = await services.readWorkloads(scenario.value)
      if (!workloads.ok) {
        if (active) setError(workloads.error)
        return
      }
      if (active) setReference({ scenario: scenario.value, workloads: workloads.value })
    })().catch((value: unknown) => {
      if (active)
        setError({
          message: value instanceof Error ? value.message : '분석 기준을 불러오지 못했습니다.',
        })
    })
    return () => {
      active = false
    }
  }, [services, attempt])
  useEffect(() => {
    let active = true
    void services.readSource(source).then(
      (value) => {
        if (active) setSourceResult({ source, attempt: sourceAttempt, value })
      },
      (value: unknown) => {
        if (active)
          setSourceResult({
            source,
            attempt: sourceAttempt,
            error:
              value instanceof Error ? value.message : '공개 성능 발행 상태를 확인하지 못했습니다.',
          })
      },
    )
    return () => {
      active = false
    }
  }, [services, source, sourceAttempt])
  const href = useCallback(
    (target: AnalysisTab) => publicAnalysisHref(organizationId, dataMode, search, target),
    [organizationId, dataMode, search],
  )
  const record = useCallback(
    (name: string, value: string) => {
      const url = new URL(window.location.href)
      if (value) url.searchParams.set(name, value)
      else url.searchParams.delete(name)
      url.searchParams.set('dataMode', dataMode)
      if (url.href !== window.location.href) window.history.replaceState(null, '', url)
    },
    [dataMode],
  )
  const recordModels = useCallback(
    (state: ModelsScreenState) => {
      const currentSource =
        new URL(window.location.href).searchParams.get('source') === 'artificial-analysis'
          ? 'artificial-analysis'
          : 'epoch'
      if (currentSource !== source) return
      record('mp', encodeModelsState(state))
    },
    [record, source],
  )
  const recordHardware = useCallback(
    (state: HardwareScreenState) => record('hw', encodeHardwareState(state)),
    [record],
  )
  const recordEvidence = useCallback(
    (selection: SupplyChainEvidenceSelection | null) => {
      const currentSource =
        new URL(window.location.href).searchParams.get('source') === 'artificial-analysis'
          ? 'artificial-analysis'
          : 'epoch'
      if (currentSource === source) onEvidenceSelection?.(selection)
    },
    [source, onEvidenceSelection],
  )
  const changeSource = (next: string) => {
    onEvidenceSelection?.(null)
    const url = new URL(window.location.href)
    url.searchParams.set('source', next)
    url.searchParams.delete('mp')
    window.history.replaceState(null, '', url)
  }
  const publicScores =
    !embedded &&
    tab === 'models' &&
    source === 'epoch' &&
    error?.code === 'REFERENCE_DATA_UNAVAILABLE'
  function retryReference() {
    setError(null)
    setAttempt((value) => value + 1)
  }
  const content = (
    <div className={styles.analysis}>
      {embedded && (
        <nav aria-label="공개 근거 종류">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={id === tab ? 'page' : undefined}
              onClick={() => {
                onEvidenceSelection?.(null)
                record('tab', id)
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      <h2 className={styles.title}>
        {tab === 'models'
          ? '모델 성능 비교'
          : tab === 'hardware'
            ? 'GPU 하드웨어 비교'
            : '공급 가격'}
      </h2>
      <p className={styles.intro}>
        {tab === 'models'
          ? publicScores
            ? '공개 벤치마크로 모델 성능을 비교합니다.'
            : '같은 수요 가정으로 모델 성능과 토큰 단가를 비교합니다.'
          : tab === 'hardware'
            ? '응답 속도별 GPU 처리량과 비용을 비교합니다.'
            : '모델·공급사별 단가와 적용 조건을 확인합니다.'}
      </p>
      {reference && (
        <details className={styles.assumptions} id="public-reference-assumptions">
          <summary>비교에 사용한 참고 수요 가정</summary>
          <p>
            기준자료의 기본 업무·수요를 사용합니다. 회사 실측 수요, 고객 품질 검증 또는 승인 예산을
            뜻하지 않습니다.
          </p>
          <p>가격 버전: {reference.scenario.releaseId}</p>
          {reference.workloads.workloads.map((workload) => (
            <div key={workload.workloadId}>
              <strong>{workload.name}</strong>
              <dl className={styles.demand}>
                {Object.entries(workload.demandProfile).map(([field, assumption]) => (
                  <div key={field}>
                    <dt>{EVIDENCE_INPUT_LABELS[field] ?? field}</dt>
                    <dd>{assumption.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </details>
      )}
      {publicScores ? (
        <>
          <PublicEciComparison />
          <details className={styles.assumptions}>
            <summary>토큰 단가 비교 자료 상태</summary>
            <p>{error.message}</p>
            <button type="button" onClick={retryReference}>
              분석 기준 다시 조회
            </button>
          </details>
        </>
      ) : error ? (
        <div role="alert">
          <p>{error.message}</p>
          <button onClick={retryReference}>분석 기준 다시 조회</button>
          {!embedded && tab === 'models' && source === 'artificial-analysis' && (
            <button type="button" onClick={() => changeSource('epoch')}>
              Epoch AI로 비교
            </button>
          )}
        </div>
      ) : !reference ? (
        <p role="status">분석 기준을 불러오는 중입니다.</p>
      ) : (
        <>
          {tab === 'models' && (
            <>
              <label className={styles.source}>
                성능 출처
                <select
                  aria-label="성능 출처"
                  value={source}
                  onChange={(event) => changeSource(event.target.value)}
                >
                  <option value="epoch">Epoch AI</option>
                  <option value="artificial-analysis">Artificial Analysis</option>
                </select>
              </label>
              {sourceError ? (
                <div role="alert">
                  <p>{sourceError}</p>
                  {source === 'artificial-analysis' && (
                    <p>
                      Artificial Analysis 무료 자료는 내부 이용 조건이 적용됩니다. 이 공개 분석
                      화면은 조직 내부 자료를 읽지 않습니다.
                    </p>
                  )}
                  <button onClick={() => setSourceAttempt((value) => value + 1)}>
                    발행 상태 다시 조회
                  </button>
                  <button onClick={() => changeSource('epoch')}>Epoch AI로 비교</button>
                </div>
              ) : !performance ? (
                <p role="status">공개 성능 자료를 확인하는 중입니다.</p>
              ) : (
                <ModelPerformanceScreen
                  key={`${source}:${performance.snapshotId}:${sourceAttempt}`}
                  initialScenario={reference.scenario}
                  services={performance.modelServices}
                  initialState={{
                    ...modelsState,
                    settings: {
                      ...modelsState.settings,
                      snapshotId: modelsState.settings?.snapshotId ?? performance.snapshotId,
                    },
                  }}
                  onStateChange={recordModels}
                  {...(onEvidenceSelection === undefined
                    ? {}
                    : { onEvidenceSelection: recordEvidence })}
                  onStartWithDefault={() => {
                    record('mp', '')
                    setSourceAttempt((value) => value + 1)
                  }}
                  workloadsHref={`${href('models')}#public-reference-assumptions`}
                  hardwareHrefFor={(settings) => {
                    const target = new URLSearchParams(search)
                    target.set(
                      'hw',
                      encodeHardwareState({ metric: 'throughput', hidden: [], settings }),
                    )
                    if (embedded) {
                      const url = new URL(window.location.href)
                      url.searchParams.set('hw', target.get('hw')!)
                      url.searchParams.set('tab', 'hardware')
                      return url.pathname + '?' + url.searchParams.toString()
                    }
                    return publicAnalysisHref(
                      organizationId,
                      dataMode,
                      target.toString(),
                      'hardware',
                    )
                  }}
                />
              )}
            </>
          )}
          {tab === 'hardware' && (
            <HardwareComparisonScreen
              key={hardwareAttempt}
              initialScenario={reference.scenario}
              services={services.hardwareServices}
              initialState={decodeHardwareState(query.get('hw') ?? '')}
              onStateChange={recordHardware}
              {...(onEvidenceSelection === undefined ? {} : { onEvidenceSelection })}
              onStartWithDefault={() => {
                record('hw', '')
                setHardwareAttempt((value) => value + 1)
              }}
            />
          )}
          {tab === 'catalog' && (
            <CatalogScreen
              services={services.catalogServices}
              releaseId={reference.scenario.releaseId}
              crossoverHref={href('hardware')}
            />
          )}
        </>
      )}
    </div>
  )
  if (embedded) return content
  return (
    <EnterpriseShell
      dto={{
        title: '시장·기술 분석',
        periodLabel: '공개 기준자료',
        dataMode,
        actions: { freeze: { reason: '공개 자료의 비교 분석입니다.' } },
      }}
      activeArea="analysis"
      statusLabel="공개 자료 비교"
      readOnlyComparison={{
        currency: reference?.scenario.displayCurrency ?? 'USD',
        costBasis: 'period_cost',
      }}
      navHrefs={{
        // 데모 공간은 연결한 화면이 있으므로 메뉴를 열어 둔다. 고객 자료 모드는 연결 전까지 잠근다.
        ...(organizationId === 'demo' && dataMode === 'demo' ? DEMO_NAVIGATION_PATHS : {}),
        analysis: href(tab),
        home:
          organizationId === 'demo'
            ? '/enterprise/demo'
            : `/enterprise/${organizationId}/decision-home?dataMode=${dataMode}`,
      }}
      tabs={tabs.map(([id, label]) => ({ label, href: href(id), current: id === tab }))}
    >
      {content}
    </EnterpriseShell>
  )
}
