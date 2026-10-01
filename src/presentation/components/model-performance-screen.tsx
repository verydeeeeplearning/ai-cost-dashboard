'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useState, useRef } from 'react'
import { CURRENT_DATA_POLL_MS } from '@/presentation/state/current-data-watch'
import type { ModelPerformanceSource } from '@/application/reference-data/model-performance-snapshot'
import type { ModelWeights } from '@/application/dtos/model-catalog'
import type {
  ModelPerformancePointDto,
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
} from '@/application/dtos/model-performance-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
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
import { selfHostText } from '@/presentation/view-models/model-performance-table'
import styles from './model-performance-screen.module.css'
import { ModelScatterChart, type ScatterChartLoader } from './model-scatter-chart'
import { CalculationFailure } from './scenario-gate'

/** 모델 성능 비교 화면이 사용하는 유스케이스다. 화면은 계산 규칙을 직접 호출하지 않는다. */
export interface ModelPerformanceServices {
  readonly currentSnapshotId?: (source: ModelPerformanceSource) => Promise<string | null>
  readonly compareModelPerformance: (
    input: ScenarioInput,
    settings: ModelPerformanceSettings,
  ) => Promise<Result<ModelPerformanceViewDto>>
}

interface ModelPerformanceScreenProps {
  readonly initialScenario: ScenarioInput
  readonly services: ModelPerformanceServices
  readonly initialState?: Partial<ModelsScreenState>
  /** 화면 상태가 바뀔 때마다 호출한다. 페이지는 공유 주소에 기록한다. */
  readonly onStateChange?: (state: ModelsScreenState) => void
  readonly chartLoader?: ScatterChartLoader
  readonly onStartWithDefault?: () => void
  /** 모델을 조합에 적용해 바뀐 시나리오를 받는다. 없으면, 적용 버튼을 표시하지 않는다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 적용한 시나리오로 조합 화면을 여는 주소를 만든다. */
  readonly mixHrefFor?: (scenario: ScenarioInput) => string
}

interface Request {
  readonly scenario: ScenarioInput
  readonly settings: ModelPerformanceSettings
}

/** 정렬 기준별 비교 함수다. 지표와 품질 대비 비용은 높은 순서, 비용은 낮은 순서이며, 값이 없으면 뒤에 둔다. */
const SORTERS: Readonly<
  Record<ModelsSort, (left: ModelPerformancePointDto, right: ModelPerformancePointDto) => number>
> = {
  score: (left, right) => Number(right.score.value) - Number(left.score.value),
  blended: (left, right) =>
    amountOf(left.blendedPricePerMillion?.amount, Infinity) -
    amountOf(right.blendedPricePerMillion?.amount, Infinity),
  requestCost: (left, right) => Number(left.requestCost.amount) - Number(right.requestCost.amount),
  qualityPerCost: (left, right) =>
    amountOf(right.qualityPerCost, -Infinity) - amountOf(left.qualityPerCost, -Infinity),
}

function amountOf(value: string | undefined, fallback: number): number {
  return value === undefined ? fallback : Number(value)
}

const SORT_DIRECTION: Readonly<Record<ModelsSort, 'ascending' | 'descending'>> = {
  score: 'descending',
  blended: 'ascending',
  requestCost: 'ascending',
  qualityPerCost: 'descending',
}

/** 등급 역전은 많을 수 있으므로 처음 몇 쌍만 표시하고, 나머지는 건수로 알린다. */
const INVERSION_LIMIT = 5

/**
 * 모델 성능 비교 화면이다(N-11). 기준 업무의 요청당 토큰으로 계산한 혼합 단가와 공개 벤치마크 지수를 산점도와 표로
 * 비교하고, 모델을 사용하는 API 대안을 업무별 조합에 적용한다. 조작 값이 바뀌면, 유스케이스로 다시 계산하고, 계산
 * 중이거나 오류가 있으면, 이전 결과를 이전 입력 기준이라고 표시한다.
 */
export function ModelPerformanceScreen({
  initialScenario,
  services,
  initialState,
  onStateChange,
  chartLoader,
  onStartWithDefault,
  onScenarioChange,
  mixHrefFor,
}: ModelPerformanceScreenProps) {
  const copy = COPY.modelsPage
  const pinnedSnapshotId = useRef(initialState?.settings?.snapshotId)
  const [settings, setSettings] = useState<ModelPerformanceSettings>(initialState?.settings ?? {})
  const [view, setView] = useState<ModelsView>(initialState?.view ?? 'chart')
  const [sort, setSort] = useState<ModelsSort>(initialState?.sort ?? 'score')
  const request = useMemo<Request>(
    () => ({ scenario: initialScenario, settings }),
    [initialScenario, settings],
  )
  const [calculated, setCalculated] = useState<ModelPerformanceViewDto>()
  const [outcome, setOutcome] = useState<{ request: Request; error?: ScreenErrorDto }>()
  const [applied, setApplied] = useState<{ text: string; href?: string }>()
  const [available, setAvailable] = useState<{ snapshotId: string; latestId: string | null }>()
  const workloadId = useId()
  const metricId = useId()
  const weightsId = useId()

  useEffect(() => {
    let cancelled = false
    const snapshotId = request.settings.snapshotId ?? pinnedSnapshotId.current
    void settle(
      services.compareModelPerformance(request.scenario, {
        ...request.settings,
        ...(snapshotId === undefined ? {} : { snapshotId }),
      }),
    ).then((result) => {
      if (cancelled) {
        return
      }
      if (result.ok) {
        pinnedSnapshotId.current = result.value.source.snapshotId
        setCalculated(result.value)
        setOutcome({ request })
      } else {
        setOutcome({ request, error: result.error })
      }
    })
    return () => {
      cancelled = true
    }
  }, [request, services])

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
      settings: { ...settings, ...(snapshotId === undefined ? {} : { snapshotId }) },
      view,
      sort,
    })
  }, [settings, view, sort, onStateChange, calculated?.source.snapshotId])

  const spec = useMemo(
    () => (calculated === undefined ? undefined : modelScatterSpec(calculated)),
    [calculated],
  )
  const rows = useMemo(
    () => (calculated === undefined ? [] : calculated.points.toSorted(SORTERS[sort])),
    [calculated, sort],
  )

  if (calculated === undefined || spec === undefined) {
    if (outcome?.error !== undefined) {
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
  const update = (patch: ModelPerformanceSettings) =>
    setSettings((current) => ({ ...current, ...patch }))
  const apply = (optionId: string, optionName: string) => {
    if (onScenarioChange === undefined) {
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
            value={calculated.workloadId}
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
        {workload === undefined ? null : (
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
        <p>{conclusionOf(calculated)}</p>
      </section>

      {applied === undefined ? null : (
        <div role="status" className={styles.applied}>
          <p>{applied.text}</p>
          {applied.href === undefined ? null : <Link href={applied.href}>{copy.openMix}</Link>}
        </div>
      )}

      {view === 'chart' ? (
        <ModelScatterChart
          spec={spec}
          {...(chartLoader === undefined ? {} : { loader: chartLoader })}
        />
      ) : null}

      <div className={styles.tableFrame}>
        <table aria-label={copy.table.label} className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{copy.table.model}</th>
              <th scope="col">{copy.table.company}</th>
              <th scope="col">{copy.table.tier}</th>
              <SortHeader label={metric.name} sortKey="score" sort={sort} onSort={setSort} />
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
                <th scope="row">{point.name}</th>
                <td>
                  {point.company} ·{' '}
                  {point.weights === null
                    ? COPY.catalogPage.unconfirmedWeights
                    : COPY.catalogPage.weights[point.weights]}
                </td>
                <td>{tierLabel(point.qualityTier)}</td>
                <td className={styles.number}>
                  {scoreValueText(metric, point.score.value)}
                  {point.score.low === undefined || point.score.high === undefined ? null : (
                    <span className={styles.interval}>
                      {`${scoreValueText(metric, point.score.low)}~${scoreValueText(metric, point.score.high)}`}
                    </span>
                  )}
                </td>
                <td className={styles.number}>
                  {point.blendedPricePerMillion === undefined
                    ? '-'
                    : formatMoneyFull(point.blendedPricePerMillion)}
                </td>
                <td className={styles.number}>{formatMoneyFull(point.requestCost)}</td>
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
                  {point.applicableOptions.length === 0 || onScenarioChange === undefined ? (
                    <span className={styles.muted}>{copy.table.notApplicable}</span>
                  ) : (
                    point.applicableOptions.map((option) => (
                      <button
                        key={option.optionId}
                        type="button"
                        className={styles.apply}
                        disabled={calculated.selectedOptionId === option.optionId}
                        onClick={() => apply(option.optionId, option.name)}
                      >
                        {copy.table.apply(option.name)}
                      </button>
                    ))
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.notes}>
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
      </div>
    </div>
  )
}

/** 요구 등급 이상 모델만으로 계산한 파레토 선의 모델 수와 혼합 단가가 가장 낮은 모델이다. */
function conclusionOf(view: ModelPerformanceViewDto): string {
  const copy = COPY.modelsPage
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
