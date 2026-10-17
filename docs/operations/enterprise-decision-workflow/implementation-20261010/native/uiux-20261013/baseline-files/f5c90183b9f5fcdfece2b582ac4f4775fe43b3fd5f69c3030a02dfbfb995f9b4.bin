'use client'

import Link from 'next/link'
import { ModelPerformanceMetrReferenceSlot } from './model-performance-metr-reference-slot'
import { MetrTimeHorizonReference } from './metr-time-horizon-reference'
import type { ModelPerformanceV3ViewDto } from '@/application/dtos/model-performance-view'
import { useEffect, useId, useMemo, useState, useRef } from 'react'
import { CURRENT_DATA_POLL_MS } from '@/presentation/state/current-data-watch'
import type { ModelPerformanceSource } from '@/application/reference-data/model-performance-snapshot'
import type { ModelWeights } from '@/application/dtos/model-catalog'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import type { HardwareComparisonSettings } from '@/application/dtos/hardware-comparison-view'
import type {
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
  ApplicableOptionDto,
  ModelPerformancePointDto,
} from '@/application/dtos/model-performance-view'
import type {
  ApplyApiCandidateRequest,
  ApiCandidateApplication,
} from '@/application/use-cases/apply-api-candidate'
import type {
  ScenarioInput,
  ModelPerformanceSelectionInput,
} from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { displayTokenPrice } from '@/presentation/view-models/catalog-view'
import { formatMoneyFull, groupDigits, tierLabel } from '@/presentation/view-models/format'
import {
  metricOf,
  modelScatterSpec,
  scoreValueText,
} from '@/presentation/view-models/model-scatter-chart'
import type {
  ModelsScreenState,
  ModelsSort,
  ModelsView,
} from '@/presentation/view-models/models-screen-state'
import {
  recalculationStatus,
  settle,
  type ScreenErrorDto,
} from '@/presentation/view-models/screen-result'
import {
  selfHostText,
  modelPerformanceRows,
  MODEL_PERFORMANCE_SORTERS as SORTERS,
} from '@/presentation/view-models/model-performance-table'
import styles from './model-performance-screen.module.css'
import { ModelScatterChart, type ScatterChartLoader } from './model-scatter-chart'
import { CalculationFailure } from './scenario-gate'
import { CatalogScreen, type CatalogServices } from './catalog-screen'
import { ConfirmDialog } from './platform/confirm-dialog'

/** 모델 성능 비교 화면이 사용하는 유스케이스다. 화면은 계산 규칙을 직접 호출하지 않는다. */
export interface ModelPerformanceServices<T = ScenarioInput> {
  readonly metrSnapshotId?: (suite: 'TH1.0' | 'TH1.1') => Promise<string>
  readonly compareVersionedModelPerformance?: (
    input: T,
    settings: ModelPerformanceSettings,
  ) => Promise<Result<ModelPerformanceViewDto | ModelPerformanceV3ViewDto>>
  readonly adoptPerformance?: (
    input: T,
    selection: ModelPerformanceSelectionInput,
    valuationDate: string,
  ) => Promise<Result<T>>
  readonly applyApiCandidate?: (
    input: T,
    request: ApplyApiCandidateRequest,
  ) => Promise<Result<ApiCandidateApplication<T>>>
  readonly catalog?: CatalogServices
  readonly currentReleaseId?: () => Promise<string>
  readonly currentSnapshotId?: (source: ModelPerformanceSource) => Promise<string | null>
  readonly compareModelPerformance: (
    input: T,
    settings: ModelPerformanceSettings,
  ) => Promise<Result<ModelPerformanceViewDto>>
}

interface ModelPerformanceScreenProps<T extends ScenarioInput | DecisionDraft> {
  readonly initialScenario: T
  readonly services: ModelPerformanceServices<T>
  readonly initialState?: Partial<ModelsScreenState>
  /** 화면 상태가 바뀔 때마다 호출한다. 페이지는 공유 주소에 기록한다. */
  readonly onStateChange?: (state: ModelsScreenState) => void
  readonly chartLoader?: ScatterChartLoader
  readonly onStartWithDefault?: () => void
  /** 모델을 조합에 적용해 바뀐 시나리오를 받는다. 없으면, 적용 버튼을 표시하지 않는다. */
  readonly onScenarioChange?: (scenario: T) => void
  readonly onComparisonChange?: (scenario: T) => void | Promise<void>
  /** 고정 공개 참조를 읽기로 선택합니다. null은 이전 출처의 선택 해제입니다. */
  readonly onEvidenceSelection?: (selection: SupplyChainEvidenceSelection | null) => void
  /** 적용한 시나리오로 조합 화면을 여는 주소를 만든다. */
  readonly mixHrefFor?: (scenario: T) => string
  readonly hardwareHrefFor?: (settings: HardwareComparisonSettings) => string
  readonly workloadsHref?: string
}

interface Request<T> {
  readonly scenario: T
  readonly settings: ModelPerformanceSettings
}

const SORT_DIRECTION: Readonly<Record<ModelsSort, 'ascending' | 'descending'>> = {
  score: 'descending',
  blended: 'ascending',
  requestCost: 'ascending',
  qualityPerCost: 'descending',
}

/** 등급 역전은 많을 수 있으므로 처음 몇 쌍만 표시하고, 나머지는 건수로 알린다. */
const INVERSION_LIMIT = 5

function isVersionedReference(
  value: ModelPerformanceViewDto | ModelPerformanceV3ViewDto,
): value is ModelPerformanceV3ViewDto {
  return 'schemaVersion' in value && value.schemaVersion === 3
}

function modelEvidenceSelection(
  view: ModelPerformanceViewDto,
  point: Pick<ModelPerformancePointDto, 'modelId'>,
  option: ApplicableOptionDto,
): Extract<SupplyChainEvidenceSelection, { kind: 'model_endpoint' }> | undefined {
  const sourceKey =
    view.source.key ??
    (view.source.name === 'Epoch AI'
      ? 'epoch'
      : view.source.name === 'Artificial Analysis'
        ? 'artificial-analysis'
        : undefined)
  const snapshotHash = view.source.snapshotHash
  if (
    view.source.scope?.kind === 'organization' ||
    view.source.withdrawal !== undefined ||
    (sourceKey !== 'epoch' && sourceKey !== 'artificial-analysis') ||
    snapshotHash === undefined ||
    !/^[a-f0-9]{64}$/.test(snapshotHash) ||
    option.priceRevisionId === undefined ||
    (option.modelId !== undefined && option.modelId !== point.modelId) ||
    [
      view.source.snapshotId,
      view.price.releaseId,
      point.modelId,
      option.optionId,
      option.priceRevisionId,
    ].some((value) => value.trim().length === 0)
  )
    return undefined
  return {
    kind: 'model_endpoint',
    performance: { sourceKey, snapshotId: view.source.snapshotId, snapshotHash },
    catalog: {
      releaseId: view.price.releaseId,
      modelId: point.modelId,
      sourceOptionId: option.optionId,
      priceRevisionId: option.priceRevisionId,
    },
  }
}

/**
 * 모델 성능 비교 화면이다(N-11). 기준 업무의 요청당 토큰으로 계산한 혼합 단가와 공개 벤치마크 지수를 산점도와 표로
 * 비교하고, 모델을 사용하는 API 대안을 업무별 조합에 적용한다. 조작 값이 바뀌면, 유스케이스로 다시 계산하고, 계산
 * 중이거나 오류가 있으면, 이전 결과를 이전 입력 기준이라고 표시한다.
 */
export function ModelPerformanceScreen<T extends ScenarioInput | DecisionDraft>({
  initialScenario,
  services,
  initialState,
  onStateChange,
  chartLoader,
  onStartWithDefault,
  onScenarioChange,
  onComparisonChange,
  onEvidenceSelection,
  mixHrefFor,
  hardwareHrefFor,
  workloadsHref = '/workloads',
}: ModelPerformanceScreenProps<T>) {
  const copy = COPY.modelsPage
  const pinnedSnapshotId = useRef(initialState?.settings?.snapshotId)
  const pinnedReleaseId = useRef(initialState?.settings?.explorationReleaseId)
  const [settings, setSettings] = useState<ModelPerformanceSettings>(initialState?.settings ?? {})
  const [view, setView] = useState<ModelsView>(initialState?.view ?? 'chart')
  const [sort, setSort] = useState<ModelsSort>(initialState?.sort ?? 'score')
  const [search, setSearch] = useState(initialState?.search ?? '')
  const [candidateIds, setCandidateIds] = useState<readonly string[]>(
    initialState?.candidateIds ?? [],
  )
  const [application, setApplication] = useState<{
    origin: T
    value: ApiCandidateApplication<T>
    kind: 'selection' | 'baseline'
    name: string
  }>()
  const [applying, setApplying] = useState(false)
  const currentInput = useRef(initialScenario)
  useEffect(() => {
    currentInput.current = initialScenario
  }, [initialScenario])
  const request = useMemo<Request<T>>(
    () => ({ scenario: initialScenario, settings }),
    [initialScenario, settings],
  )
  const [calculated, setCalculated] = useState<ModelPerformanceViewDto>()
  const [versionedReference, setVersionedReference] = useState<ModelPerformanceV3ViewDto>()
  const [evidenceRead, setEvidenceRead] = useState<{
    request: Request<T>
    services: ModelPerformanceServices<T>
  }>()
  const [selectedEvidence, setSelectedEvidence] = useState<{
    selection: Extract<SupplyChainEvidenceSelection, { kind: 'model_endpoint' }>
    services: ModelPerformanceServices<T>
  }>()
  const evidenceLifetime = useRef({
    request,
    services,
    listener: onEvidenceSelection,
    active: true,
  })
  useEffect(() => {
    evidenceLifetime.current = { request, services, listener: onEvidenceSelection, active: true }
    return () => {
      evidenceLifetime.current.active = false
    }
  }, [request, services, onEvidenceSelection])
  const [outcome, setOutcome] = useState<{
    request: Request<T>
    error?: ScreenErrorDto
    explorationReleaseId?: string
  }>()
  const [applied, setApplied] = useState<{ text: string; href?: string }>()
  const [available, setAvailable] = useState<{ snapshotId: string; latestId: string | null }>()
  const workloadId = useId()
  const metricId = useId()
  const weightsId = useId()

  useEffect(() => {
    let cancelled = false
    const snapshotId = request.settings.snapshotId ?? pinnedSnapshotId.current
    void settle(
      (async () => {
        const explorationReleaseId =
          request.settings.explorationReleaseId ??
          pinnedReleaseId.current ??
          (await services.currentReleaseId?.())
        if (!cancelled && explorationReleaseId !== undefined)
          pinnedReleaseId.current = explorationReleaseId
        return (services.compareVersionedModelPerformance ?? services.compareModelPerformance)(
          request.scenario,
          {
            ...request.settings,
            ...(explorationReleaseId === undefined ? {} : { explorationReleaseId }),
            ...(snapshotId === undefined ? {} : { snapshotId }),
          },
        )
      })(),
    ).then((result) => {
      if (cancelled) {
        return
      }
      if (result.ok) {
        pinnedSnapshotId.current = result.value.source.snapshotId
        if (isVersionedReference(result.value)) {
          setVersionedReference(result.value)
          setCalculated(undefined)
          setEvidenceRead(undefined)
          setOutcome({ request })
          return
        }
        setVersionedReference(undefined)
        if (
          services.currentReleaseId !== undefined ||
          request.settings.explorationReleaseId !== undefined
        )
          pinnedReleaseId.current = result.value.price.releaseId
        setCalculated(result.value)
        setEvidenceRead({ request, services })
        setOutcome({ request })
      } else {
        setOutcome({ request, error: result.error, explorationReleaseId: pinnedReleaseId.current })
      }
    })
    return () => {
      cancelled = true
    }
  }, [request, services])

  useEffect(() => {
    if (selectedEvidence === undefined) return
    const selection = selectedEvidence.selection
    const ready = evidenceRead?.request === request && evidenceRead.services === services
    const invalidated =
      versionedReference !== undefined ||
      selectedEvidence.services !== services ||
      (settings.snapshotId !== undefined &&
        settings.snapshotId !== selection.performance.snapshotId) ||
      (settings.explorationReleaseId !== undefined &&
        settings.explorationReleaseId !== selection.catalog.releaseId) ||
      (ready &&
        calculated !== undefined &&
        !modelPerformanceRows(calculated, '', 'score').some((point) =>
          point.applicableOptions?.some(
            (option) =>
              JSON.stringify(modelEvidenceSelection(calculated, point, option)) ===
              JSON.stringify(selection),
          ),
        ))
    if (onEvidenceSelection === undefined || invalidated) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        setSelectedEvidence((current) => (current === selectedEvidence ? undefined : current))
        if (invalidated) onEvidenceSelection?.(null)
      })
      return () => {
        active = false
      }
    }
  }, [
    selectedEvidence,
    services,
    request,
    evidenceRead,
    calculated,
    versionedReference,
    settings.snapshotId,
    settings.explorationReleaseId,
    onEvidenceSelection,
  ])

  const source = calculated?.source,
    currentSnapshotId = services.currentSnapshotId
  useEffect(() => {
    if (source === undefined || currentSnapshotId === undefined) return
    let active = true,
      sequence = 0
    const refresh = () => {
      const requestId = ++sequence
      currentSnapshotId(source).then(
        (latestId) => {
          if (active && requestId === sequence)
            setAvailable({ snapshotId: source.snapshotId, latestId })
        },
        () => undefined,
      )
    }
    refresh()
    const timer = setInterval(refresh, CURRENT_DATA_POLL_MS)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [source, currentSnapshotId])

  useEffect(() => {
    const snapshotId = settings.snapshotId ?? calculated?.source.snapshotId
    onStateChange?.({
      settings: {
        ...settings,
        ...(snapshotId === undefined ? {} : { snapshotId }),
        ...(services.currentReleaseId === undefined || calculated === undefined
          ? {}
          : { explorationReleaseId: calculated.price.releaseId }),
      },
      view,
      sort,
      ...(search === '' ? {} : { search }),
      ...(candidateIds.length === 0 ? {} : { candidateIds }),
    })
  }, [
    settings,
    view,
    sort,
    search,
    candidateIds,
    onStateChange,
    calculated,
    services.currentReleaseId,
  ])

  const rows = useMemo(
    () => (calculated === undefined ? [] : modelPerformanceRows(calculated, search, sort)),
    [calculated, sort, search],
  )
  const spec = useMemo(() => {
    if (calculated === undefined) return undefined
    const visible = new Set(rows.map((row) => row.modelId))
    return modelScatterSpec({
      ...calculated,
      points: calculated.points.filter((point) => visible.has(point.modelId)),
    })
  }, [calculated, rows])

  if (versionedReference !== undefined) {
    if (outcome?.error)
      return <CalculationFailure text={outcome.error.message} error={outcome.error} />
    if (outcome?.request !== request)
      return <p role="status">고정 외부 참고를 다시 읽는 중입니다.</p>
    if (versionedReference.source.key === 'metr')
      return <MetrTimeHorizonReference reference={versionedReference} />
    return (
      <section>
        <h2>{versionedReference.source.title}</h2>
        <p>출처 조건의 지표 참고입니다. 품질·원가 순위나 기업 적격 판정으로 전환하지 않습니다.</p>
        {versionedReference.models.map((model) => (
          <section key={model.key}>
            <h3>{model.sourceModel}</h3>
            {model.measurements.map((value) => {
              const metric = versionedReference.metrics.find((item) => item.id === value.metric)
              return (
                <p key={value.metric}>
                  {metric?.name ?? value.metric}: {value.value ?? '미확인'}{' '}
                  {metric?.unit ?? '미확인 단위'} · {metric?.basis} · CI {value.low ?? '미제공'}–
                  {value.high ?? '미제공'} · CI 수준 {value.confidence?.level ?? '미확인'}
                </p>
              )
            })}
          </section>
        ))}
        <p>이용 권리: {versionedReference.source.referenceRights}</p>
      </section>
    )
  }
  if (calculated === undefined || spec === undefined) {
    if (outcome?.error !== undefined) {
      if (
        outcome.error.code === 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND' &&
        request.settings.snapshotId === undefined &&
        services.catalog !== undefined
      )
        return (
          <>
            <p role="status">현재 조회할 성능 자료가 없다. 발행 모델과 가격 목록을 확인한다.</p>
            <CatalogScreen
              services={services.catalog}
              releaseId={outcome.explorationReleaseId ?? initialScenario.releaseId}
              crossoverHref={workloadsHref}
            />
          </>
        )
      return (
        <CalculationFailure
          text={outcome.error.message}
          error={outcome.error}
          {...(onStartWithDefault === undefined ? {} : { onStartWithDefault })}
        />
      )
    }
    return <p role="status">{copy.loading}</p>
  }

  const status = recalculationStatus(outcome?.error, outcome?.request !== request, {
    invalid: COPY.hardwarePage.invalid,
    calculating: COPY.hardwarePage.calculating,
  })
  const metric = metricOf(calculated)
  const workload = calculated.workloads.find(({ id }) => id === calculated.workloadId)
  const applicationPending =
    onScenarioChange === undefined ||
    (calculated.catalogSchemaVersion === 3 && services.applyApiCandidate === undefined) ||
    calculated.costBasis === 'model_listing'
  const evidenceReady =
    evidenceRead?.request === request &&
    evidenceRead.services === services &&
    outcome?.error === undefined
  const selectEvidence = (
    selection: Extract<SupplyChainEvidenceSelection, { kind: 'model_endpoint' }>,
  ) => {
    const lifetime = evidenceLifetime.current
    if (
      !evidenceReady ||
      !lifetime.active ||
      lifetime.request !== request ||
      lifetime.services !== services ||
      lifetime.listener === undefined
    )
      return
    setSelectedEvidence({ selection, services })
    lifetime.listener(selection)
  }
  const update = (patch: ModelPerformanceSettings) =>
    setSettings((current) => ({ ...current, ...patch }))
  const apply = (optionId: string, optionName: string) => {
    if (
      onScenarioChange === undefined ||
      calculated.workloadId === null ||
      calculated.costBasis === 'model_listing' ||
      calculated.catalogSchemaVersion === 3 ||
      calculated.price.releaseId !== initialScenario.releaseId
    ) {
      return
    }
    const scenario = {
      ...initialScenario,
      selection: { ...initialScenario.selection, [calculated.workloadId]: optionId },
    }
    onScenarioChange(scenario)
    setApplied({
      text: copy.applied(workload?.name ?? calculated.workloadId, optionName),
      ...(mixHrefFor === undefined ? {} : { href: mixHrefFor(scenario) }),
    })
  }

  const commitApplication = async (value: ApiCandidateApplication<T>, name: string) => {
    if (value.releaseChanged && onComparisonChange !== undefined) {
      await onComparisonChange(value.input)
      setApplication(undefined)
      return
    }
    onScenarioChange?.(value.input)
    setApplication(undefined)
    setApplied({
      text: copy.applied(workload?.name ?? calculated.workloadId ?? '', name),
      ...(mixHrefFor === undefined ? {} : { href: mixHrefFor(value.input) }),
    })
  }
  const applyCandidate = async (
    option: ApplicableOptionDto,
    kind: 'selection' | 'baseline' = 'selection',
  ) => {
    if (option.modelId === undefined) {
      if (kind === 'selection') apply(option.optionId, option.name)
      return
    }
    if (services.applyApiCandidate === undefined || calculated.workloadId === null || applying)
      return
    const origin = initialScenario
    setApplying(true)
    const result = await settle(
      services.applyApiCandidate(origin, {
        workloadId: calculated.workloadId,
        modelId: option.modelId,
        sourceOptionId: option.optionId,
        ...(option.priceRevisionId === undefined
          ? {}
          : { priceRevisionId: option.priceRevisionId }),
        releaseId: calculated.price.releaseId,
        valuationDate: origin.references?.valuationDate ?? new Date().toISOString().slice(0, 10),
        target: kind,
      }),
    )
    setApplying(false)
    if (currentInput.current !== origin) {
      setApplied({ text: '입력이 바뀌었다. 현재 조건으로 후보를 다시 적용한다.' })
      return
    }
    if (!result.ok) {
      setApplied({ text: result.error.message })
      return
    }
    if (result.value.releaseChanged || kind === 'baseline')
      setApplication({ origin, value: result.value, kind, name: option.name })
    else await commitApplication(result.value, option.name)
  }
  const adoptPerformance = async (modelId: string, modelRevisionId: string) => {
    if (
      services.adoptPerformance === undefined ||
      calculated.source.snapshotHash === undefined ||
      applying
    )
      return
    const origin = initialScenario
    setApplying(true)
    const result = await settle(
      services.adoptPerformance(
        origin,
        {
          modelId,
          modelRevisionId,
          snapshotId: calculated.source.snapshotId,
          snapshotHash: calculated.source.snapshotHash,
          metricIds: [calculated.metric],
        },
        origin.references?.valuationDate ?? new Date().toISOString().slice(0, 10),
      ),
    )
    setApplying(false)
    if (currentInput.current !== origin) {
      setApplied({ text: '입력이 바뀌었다. 현재 조건으로 근거를 다시 채택한다.' })
      return
    }
    if (result.ok) {
      onScenarioChange?.(result.value)
      setApplied({
        text: '선택한 고정 성능 근거를 채택했다. 같은 모델의 이전 근거는 현재 입력에서 교체한다.',
      })
    } else setApplied({ text: result.error.message })
  }

  return (
    <div className={styles.screen} data-snapshot-id={calculated.source.snapshotId}>
      {available?.snapshotId !== calculated.source.snapshotId ||
      available.latestId === calculated.source.snapshotId ? null : available.latestId === null ? (
        <p role="status">{copy.noCurrentPerformance}</p>
      ) : (
        <div className={styles.note}>
          <p>{copy.newPerformance}</p>
          <button type="button" onClick={() => update({ snapshotId: available.latestId! })}>
            {copy.refreshPerformance}
          </button>
        </div>
      )}
      {calculated.source.withdrawal === undefined ? null : (
        <p role="status">{copy.withdrawnPerformance(calculated.source.withdrawal.reason)}</p>
      )}
      <section aria-label={copy.controls} className={styles.controls}>
        <div className={styles.field}>
          <label htmlFor={workloadId}>{copy.workload}</label>
          <select
            id={workloadId}
            value={calculated.workloadId ?? ''}
            onChange={(event) => update({ workloadId: event.target.value })}
          >
            {calculated.workloads.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor={metricId}>{copy.metric}</label>
          <select
            id={metricId}
            value={calculated.metric}
            onChange={(event) =>
              update({ metric: event.target.value as ModelPerformanceSettings['metric'] })
            }
          >
            {calculated.metrics.map((item) => (
              <option key={item.id} value={item.id}>
                {copy.metricLabels[item.id] ?? item.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor={weightsId}>{copy.weights}</label>
          <select
            id={weightsId}
            value={calculated.weights ?? ''}
            onChange={(event) =>
              setSettings((current) => {
                const { weights: _weights, ...rest } = current
                void _weights
                return event.target.value === ''
                  ? rest
                  : { ...rest, weights: event.target.value as ModelWeights }
              })
            }
          >
            <option value="">{copy.all}</option>
            <option value="open">{COPY.catalogPage.weights.open}</option>
            <option value="closed">{COPY.catalogPage.weights.closed}</option>
          </select>
        </div>
        <fieldset className={styles.viewToggle}>
          <legend>{copy.view}</legend>
          {(['chart', 'table'] as const).map((item) => (
            <label key={item}>
              <input
                type="radio"
                name="models-view"
                value={item}
                checked={view === item}
                onChange={() => setView(item)}
              />
              {item === 'chart' ? copy.viewChart : copy.viewTable}
            </label>
          ))}
        </fieldset>
        <label className={styles.field}>
          모델 검색
          <input
            type="search"
            value={search}
            maxLength={200}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {workload === undefined || calculated.costBasis === 'model_listing' ? null : (
          <p className={styles.shape}>
            {copy.workloadShape(
              groupDigits(workload.inputTokens),
              groupDigits(workload.outputTokens),
              workload.multiplier,
            )}
          </p>
        )}
        {status === '' ? null : (
          <p role="status" className={styles.status}>
            {status}
          </p>
        )}
      </section>

      <section aria-label={COPY.hardwarePage.conclusion.label} className={styles.conclusion}>
        <p>
          {search.trim() === '' ? null : '검색 전 후보 기준: '}
          {calculated.costBasis === 'model_listing'
            ? '업무 수요를 입력하면 후보의 참고 비용을 비교할 수 있다.'
            : conclusionOf(calculated)}
        </p>
        {calculated.costBasis === 'model_listing' ? (
          <Link href={workloadsHref}>업무·조건 입력</Link>
        ) : null}
        {calculated.costBasis === 'workload_reference' ? (
          <p>대상 업무 수요의 참고 비용이다. 전체 견적 금액이나 기준 대비 절감액은 아니다.</p>
        ) : null}
      </section>
      <p>
        견적 기준자료: {calculated.estimateReleaseId ?? initialScenario.releaseId} · 탐색 모델·가격:{' '}
        {calculated.price.releaseId} · 성능: {calculated.source.snapshotId}
      </p>
      {calculated.price.releaseId !== initialScenario.releaseId ? (
        <p role="status">탐색 자료와 현재 견적 버전이 다르다. 현재 견적과 선택은 유지한다.</p>
      ) : null}
      {(calculated.inputIssues?.length ?? 0) === 0 ? null : (
        <p role="alert">
          대상 업무 입력 {calculated.inputIssues!.length}개를 확인해야 참고 비용을 계산할 수 있다.{' '}
          <Link href={workloadsHref}>업무·조건 확인</Link>
        </p>
      )}
      {view !== 'chart' ? null : spec.points.length === 0 ? (
        <section className={styles.chartEmpty} aria-label={copy.chartEmpty.label}>
          <h2>{copy.chartEmpty.title}</h2>
          <p>
            {rows.length === 0
              ? copy.chartEmpty.filtered
              : calculated.costBasis === 'model_listing'
                ? copy.chartEmpty.demand
                : copy.chartEmpty.values}
          </p>
          <div className={styles.emptyActions}>
            {rows.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  if (settings.weights !== undefined)
                    setSettings((current) => {
                      const { weights: _weights, ...rest } = current
                      void _weights
                      return rest
                    })
                }}
              >
                {copy.chartEmpty.resetFilters}
              </button>
            ) : calculated.costBasis === 'model_listing' ? (
              <Link href={workloadsHref}>{copy.chartEmpty.enterDemand}</Link>
            ) : null}
            <button type="button" onClick={() => setView('table')}>
              {copy.chartEmpty.showTable}
            </button>
          </div>
        </section>
      ) : (
        <ModelScatterChart
          spec={spec}
          {...(chartLoader === undefined ? {} : { loader: chartLoader })}
        />
      )}

      {calculated.currentSelection === undefined ? null : (
        <p>
          현재 선택: {calculated.currentSelection.name} · {calculated.currentSelection.model}
          {calculated.currentSelection.inCandidates &&
          (search.trim() === '' || rows.some((row) => row.selected))
            ? ''
            : ' · 현재 후보 필터나 탐색 목록 밖에 있다.'}
        </p>
      )}
      <p role="status">
        후보 표 {rows.length}개 · 검색·공개 조건 제외{' '}
        {Math.max(0, (calculated.totalModels ?? rows.length) - rows.length)}개 · 그래프{' '}
        {spec.points.length}개 · 그래프 제외 {rows.length - spec.points.length}개. 가격·성능·수요가
        없거나 로그 축의 양수 조건을 충족하지 않은 행은 표에서 확인한다.
      </p>

      {applied === undefined ? null : (
        <div role="status" className={styles.applied}>
          <p>{applied.text}</p>
          {applied.href === undefined ? null : <Link href={applied.href}>{copy.openMix}</Link>}
        </div>
      )}

      <p>표를 좌우로 이동하면 성능·단가·후보를 함께 볼 수 있습니다.</p>
      <div
        className={styles.tableFrame}
        data-testid="model-candidates"
        tabIndex={0}
        role="region"
        aria-label="모델 비교 표 가로 스크롤"
      >
        <table aria-label={copy.table.label} className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{copy.table.model}</th>
              <th scope="col">{copy.table.company}</th>
              <th scope="col">{copy.table.tier}</th>
              <SortHeader label={metric.name} sortKey="score" sort={sort} onSort={setSort} />
              <th scope="col">입력 단가(100만 토큰당)</th>
              <th scope="col">출력 단가(100만 토큰당)</th>
              <SortHeader
                label={copy.table.blended}
                sortKey="blended"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={copy.table.requestCost}
                sortKey="requestCost"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={copy.table.qualityPerCost}
                sortKey="qualityPerCost"
                sort={sort}
                onSort={setSort}
              />
              <th scope="col">{copy.table.selfHost}</th>
              <th scope="col">{copy.table.action}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((point) => (
              <tr key={point.modelId} data-selected={point.selected || undefined}>
                <th scope="row">
                  {point.name}
                  {(point.externalIds?.length ?? 0) === 0 ? null : (
                    <small className={styles.identifier}>{point.externalIds!.join(', ')}</small>
                  )}
                </th>
                <td className={styles.company}>
                  {point.company} ·{' '}
                  {point.weights === null
                    ? COPY.catalogPage.unconfirmedWeights
                    : COPY.catalogPage.weights[point.weights]}
                </td>
                <td className={styles.tier}>{tierLabel(point.qualityTier)}</td>
                <td className={styles.number}>
                  {point.score === undefined
                    ? '성능 미확인'
                    : scoreValueText(metric, point.score.value)}
                  {point.score?.low === undefined || point.score.high === undefined ? null : (
                    <span className={styles.interval}>
                      {`${scoreValueText(metric, point.score.low)}~${scoreValueText(metric, point.score.high)}`}
                    </span>
                  )}
                </td>
                <td className={styles.number}>
                  {point.price === undefined
                    ? (point.observedPrices?.length ?? 0) === 0
                      ? '가격 미확인'
                      : displayTokenPrice(
                          { observedPrices: point.observedPrices },
                          'inputPerMillion',
                        ).text
                    : formatMoneyFull(point.price.inputPerMillion)}
                  {point.price === undefined && (point.observedPrices?.length ?? 0) > 0 ? (
                    <small className={styles.interval}>수집 가격</small>
                  ) : null}
                </td>
                <td className={styles.number}>
                  {point.price === undefined
                    ? (point.observedPrices?.length ?? 0) === 0
                      ? '가격 미확인'
                      : displayTokenPrice(
                          { observedPrices: point.observedPrices },
                          'outputPerMillion',
                        ).text
                    : formatMoneyFull(point.price.outputPerMillion)}
                  {point.price === undefined && (point.observedPrices?.length ?? 0) > 0 ? (
                    <small className={styles.interval}>수집 가격</small>
                  ) : null}
                </td>
                <td className={styles.number}>
                  {point.blendedPricePerMillion === undefined
                    ? '계산 조건 확인 필요'
                    : formatMoneyFull(point.blendedPricePerMillion)}
                </td>
                <td className={styles.number}>
                  {point.requestCost === undefined
                    ? '계산 조건 확인 필요'
                    : formatMoneyFull(point.requestCost)}
                </td>
                <td className={styles.number}>
                  {point.qualityPerCost === undefined
                    ? '-'
                    : groupDigits(Math.round(Number(point.qualityPerCost)).toString())}
                </td>
                <td className={styles.selfHost}>{selfHostText(point.selfHost)}</td>
                <td>
                  <div className={styles.badges}>
                    {point.onFrontier ? (
                      <span className={styles.badge}>{copy.table.onFrontier}</span>
                    ) : null}
                    {point.selected ? (
                      <span className={styles.badge}>{copy.table.selected}</span>
                    ) : null}
                  </div>
                  <span className={styles.muted}>
                    {point.reasons
                      .map(
                        (reason) =>
                          copy.missing.reasons[reason as keyof typeof copy.missing.reasons] ??
                          reason,
                      )
                      .join(' · ')}
                  </span>
                  {point.benchmarkModelKey === undefined ||
                  calculated.workloadId == null ||
                  hardwareHrefFor === undefined ? null : (
                    <Link
                      href={hardwareHrefFor({
                        workloadId: calculated.workloadId,
                        modelKey: point.benchmarkModelKey,
                        ...(calculated.selectedApiOptionId === undefined
                          ? {}
                          : { apiOptionId: calculated.selectedApiOptionId }),
                      })}
                    >
                      GPU로 비교
                    </Link>
                  )}
                  <button
                    type="button"
                    className={styles.apply}
                    disabled={candidateIds.length >= 20 && !candidateIds.includes(point.modelId)}
                    onClick={() =>
                      setCandidateIds((current) =>
                        current.includes(point.modelId)
                          ? current.filter((id) => id !== point.modelId)
                          : [...current, point.modelId],
                      )
                    }
                  >
                    {candidateIds.includes(point.modelId) ? '후보에서 제거' : '후보에 추가'}
                  </button>
                  {onEvidenceSelection === undefined
                    ? null
                    : point.applicableOptions?.map((option) => {
                        const selection = modelEvidenceSelection(calculated, point, option)
                        return selection === undefined ? null : (
                          <button
                            key={`evidence:${option.optionId}:${option.priceRevisionId}`}
                            type="button"
                            className={styles.apply}
                            aria-label={`${point.name} · ${option.name} 검토 근거 선택`}
                            aria-pressed={
                              JSON.stringify(selectedEvidence?.selection) ===
                              JSON.stringify(selection)
                            }
                            disabled={!evidenceReady || applying}
                            onClick={() => selectEvidence(selection)}
                          >
                            {option.name} 검토 근거 선택
                          </button>
                        )
                      })}
                  {services.adoptPerformance === undefined ||
                  point.modelRevisionId === undefined ||
                  calculated.source.snapshotHash === undefined ||
                  calculated.source.withdrawal !== undefined ? null : (
                    <button
                      type="button"
                      className={styles.apply}
                      disabled={applying || onScenarioChange === undefined}
                      onClick={() => void adoptPerformance(point.modelId, point.modelRevisionId!)}
                    >
                      성능 근거 채택
                    </button>
                  )}
                  {(point.applicableOptions?.length ?? 0) === 0 || applicationPending ? (
                    <span className={styles.muted}>
                      {applicationPending ? '가격·조건 검토 필요' : copy.table.notApplicable}
                    </span>
                  ) : (
                    point.applicableOptions?.map((option) => (
                      <button
                        key={`${option.optionId}:${option.priceRevisionId ?? ''}`}
                        type="button"
                        className={styles.apply}
                        disabled={
                          applying ||
                          (option.modelId === undefined &&
                            calculated.selectedOptionId === option.optionId)
                        }
                        onClick={() => void applyCandidate(option)}
                      >
                        {copy.table.apply(option.name)}
                        {option.price === undefined
                          ? ''
                          : ` · 입력 ${formatMoneyFull(option.price.inputPerMillion)} / 출력 ${formatMoneyFull(option.price.outputPerMillion)} (100만 토큰)`}
                      </button>
                    ))
                  )}
                  {applicationPending || initialScenario.baselineSelection === null
                    ? null
                    : point.applicableOptions
                        ?.filter((option) => option.modelId !== undefined)
                        .map((option) => (
                          <button
                            key={`baseline:${option.optionId}:${option.priceRevisionId ?? ''}`}
                            type="button"
                            className={styles.apply}
                            disabled={applying}
                            onClick={() => void applyCandidate(option, 'baseline')}
                          >
                            {option.name} 기준으로 변경
                          </button>
                        ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.notes}>
        <p>검토 후보 {candidateIds.length}개다. 후보 추가는 계산과 기준 조합을 바꾸지 않는다.</p>
        {calculated.tierInversions.length === 0 ? null : (
          <section className={styles.note}>
            <h2>{copy.inversions.heading(calculated.tierInversions.length)}</h2>
            <p className={styles.muted}>{copy.inversions.note}</p>
            <ul>
              {calculated.tierInversions.slice(0, INVERSION_LIMIT).map((item) => (
                <li key={`${item.lowerTier.modelId}:${item.higherTier.modelId}`}>
                  {copy.inversions.item(
                    item.lowerTier.name,
                    tierLabel(item.lowerTier.qualityTier),
                    item.higherTier.name,
                    tierLabel(item.higherTier.qualityTier),
                  )}
                </li>
              ))}
            </ul>
            {calculated.tierInversions.length > INVERSION_LIMIT ? (
              <p className={styles.muted}>
                {copy.inversions.more(calculated.tierInversions.length - INVERSION_LIMIT)}
              </p>
            ) : null}
          </section>
        )}
        {calculated.missing.length === 0 ? null : (
          <section className={styles.note}>
            <h2>{copy.missing.heading(calculated.missing.length)}</h2>
            <ul>
              {calculated.missing.map((item) => (
                <li key={item.modelId}>
                  {`${item.name}: ${copy.missing.reasons[item.reason] ?? item.reason}`}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className={styles.note}>
          <h2>{copy.sources.heading}</h2>
          <p>
            {copy.sources.performance(calculated.source.citation)}{' '}
            <a href={calculated.source.licenseUrl} target="_blank" rel="noreferrer noopener">
              {copy.sources.license}
            </a>
          </p>
          <p>{copy.sources.price(calculated.price.title, calculated.price.priceAsOf)}</p>
          <p className={styles.muted}>{copy.sources.limitation}</p>
        </section>
        <ModelPerformanceMetrReferenceSlot
          input={initialScenario}
          snapshotId={services.metrSnapshotId}
          compare={services.compareVersionedModelPerformance}
        />
      </div>
      {application === undefined ? null : (
        <ConfirmDialog
          title={
            application.value.releaseChanged ? '새 기준자료로 비교안 만들기' : '비교 기준 변경'
          }
          message={`${application.value.releaseChanged ? '기준자료 전체의 가격·가정이 바뀔 수 있다. 원래 검토와 고정 실행을 보존한 비교안을 만든다.' : '대상 업무의 기준만 바꾸며 선택안과 다른 업무의 기준은 유지한다.'} ${application.value.beforeCost?.status === 'calculated' && application.value.afterCost?.status === 'calculated' ? `변경 전 ${formatMoneyFull(application.value.beforeCost.value)} → 변경 후 ${formatMoneyFull(application.value.afterCost.value)}다.` : '전체 금액은 필수 조건과 최초 기준 조합을 확인한 뒤 계산한다.'}`}
          confirmLabel={application.value.releaseChanged ? '비교안 만들기' : '기준 변경'}
          pending={applying}
          onCancel={() => setApplication(undefined)}
          onConfirm={() => {
            if (application.origin !== initialScenario) {
              setApplication(undefined)
              setApplied({ text: '입력이 바뀌었다. 후보를 다시 적용한다.' })
              return
            }
            setApplying(true)
            void commitApplication(application.value, application.name)
              .catch(() => setApplied({ text: '비교안을 만들지 못했다. 원래 입력을 유지한다.' }))
              .finally(() => setApplying(false))
          }}
        />
      )}
    </div>
  )
}

/** 요구 등급 이상 모델만으로 계산한 파레토 선의 모델 수와 혼합 단가가 가장 낮은 모델이다. */
function conclusionOf(view: ModelPerformanceViewDto): string {
  const copy = COPY.modelsPage
  if (view.workloads.find((row) => row.id === view.workloadId)?.requiredTier === null)
    return '품질 조건을 설정하지 않아 요구 등급의 충족 여부를 판단하지 않는다.'
  const frontier = view.points.filter(
    (point) =>
      point.meetsRequiredTier &&
      point.onEligibleFrontier &&
      point.blendedPricePerMillion !== undefined,
  )
  const cheapest = frontier.toSorted(SORTERS.blended).at(0)
  if (cheapest?.blendedPricePerMillion === undefined) {
    return copy.noConclusion
  }
  return copy.conclusion(
    frontier.length,
    cheapest.name,
    formatMoneyFull(cheapest.blendedPricePerMillion),
  )
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  readonly label: string
  readonly sortKey: ModelsSort
  readonly sort: ModelsSort
  readonly onSort: (sort: ModelsSort) => void
}) {
  return (
    <th scope="col" aria-sort={sort === sortKey ? SORT_DIRECTION[sortKey] : undefined}>
      <button
        type="button"
        className={styles.sort}
        aria-label={COPY.modelsPage.table.sortBy(label)}
        onClick={() => onSort(sortKey)}
      >
        {label}
      </button>
    </th>
  )
}
