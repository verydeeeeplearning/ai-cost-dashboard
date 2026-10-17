'use client'

import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'

import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CostValueDto, MoneyDto } from '@/application/dtos/common'
import {
  PRICE_REGIONS,
  type AppliedHardwareOptionDto,
  type ApplyHardwareRequest,
  type HardwareComparisonSettings,
  type HardwareComparisonViewDto,
  type HardwareRowDto,
  type HardwareSettings,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { CrossoverSettings } from '@/application/dtos/crossover-view'
import type { Result } from '@/application/errors'
import { COPY, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import {
  compactNumber,
  formatMoneyFull,
  formatPercent,
  formatSpeed,
  formatTokens,
  groupDigits,
  tierLabel,
} from '@/presentation/view-models/format'
import {
  curveConfigText,
  HARDWARE_METRICS,
  hardwareChartSpec,
  hardwareColorToken,
  hardwareMeasurementSource,
  hardwarePriceSourceText,
  type HardwareMetric,
  type MeasurementSourceText,
} from '@/presentation/view-models/hardware-curve-chart'
import {
  hardwareConclusionOf,
  splitHardwareRows,
} from '@/presentation/view-models/hardware-conclusion'
import type { HardwareScreenState } from '@/presentation/view-models/hardware-screen-state'
import {
  recalculationStatus,
  settle,
  type ScreenErrorDto,
} from '@/presentation/view-models/screen-result'
import { EvidenceDrawer } from './evidence-drawer'
import styles from './hardware-comparison-screen.module.css'
import { HardwareCurveChart, type ChartLoader } from './hardware-curve-chart'
import { CalculationFailure } from './scenario-gate'

/** 하드웨어 비교 화면이 사용하는 유스케이스다. 화면은 계산 규칙을 직접 호출하지 않는다. */
export interface HardwareComparisonServices<T = ScenarioInput> {
  readonly compareHardware: (
    input: T,
    settings: HardwareComparisonSettings,
  ) => Promise<Result<HardwareComparisonViewDto>>
  /** 하드웨어를 대상 업무에 적용한 시나리오를 만든다. 없으면, 조합에 적용 버튼을 표시하지 않는다. */
  readonly applyHardwareOption?: (
    input: T,
    request: ApplyHardwareRequest,
  ) => Promise<Result<AppliedHardwareOptionDto<T>>>
}

export type { HardwareScreenState }

interface HardwareComparisonScreenProps<T extends ScenarioInput | DecisionDraft> {
  readonly initialScenario: T
  readonly services: HardwareComparisonServices<T>
  readonly initialState?: Partial<HardwareScreenState>
  /** 화면 상태가 바뀔 때마다 호출한다. 페이지는 공유 주소에 기록한다. */
  readonly onStateChange?: (state: HardwareScreenState) => void
  readonly chartLoader?: ChartLoader
  readonly onStartWithDefault?: () => void
  /** 하드웨어를 조합에 적용해 바뀐 시나리오를 받는다. 없으면, 조합에 적용 버튼을 표시하지 않는다. */
  readonly onScenarioChange?: (scenario: T) => void
  /** 고정 공개 참조를 읽기로 선택합니다. null은 이전 측정의 선택 해제입니다. */
  readonly onEvidenceSelection?: (selection: SupplyChainEvidenceSelection | null) => void
  /** 적용한 시나리오로 조합 화면을 여는 주소를 만든다. */
  readonly mixHrefFor?: (scenario: T) => string
  readonly crossoverHrefFor?: (scenario: T, settings: CrossoverSettings) => string
}

interface Request<T> {
  readonly scenario: T
  readonly settings: HardwareComparisonSettings
}

interface Outcome<T> {
  readonly request: Request<T>
  readonly error?: ScreenErrorDto
}

/**
 * 조합에 적용한 결과다. 적용하면, 결과 문구와 조합 화면 주소를, 적용하지 못하면, 사유를 표시한다. 적용했지만, 가격의
 * 단가 조건이 시나리오와 다르면, 안내(notice)를 결과 문구와 별도의 경고로 표시한다.
 */
type ApplyOutcome =
  | {
      readonly status: 'applied'
      readonly text: string
      readonly notice?: string
      readonly href?: string
      readonly linkText?: string
      readonly crossoverHref?: string
    }
  | { readonly status: 'failed'; readonly text: string }

/**
 * GPU 하드웨어 비교 화면이다. 화면의 중심은 하드웨어별 처리량 곡선 그래프이고, 필요 GPU 수와 월 비용은 같은 패널에서
 * 그래프의 운영점에서 읽은 값으로만 표시한다(SC8). 조작 값이 바뀌면, 유스케이스로 다시 계산하고, 계산 중이거나 입력
 * 오류가 있으면, 이전 결과를 이전 입력 기준이라고 표시한다.
 */
export function HardwareComparisonScreen<T extends ScenarioInput | DecisionDraft = ScenarioInput>({
  initialScenario,
  services,
  initialState,
  onStateChange,
  chartLoader,
  onStartWithDefault,
  onScenarioChange,
  onEvidenceSelection,
  mixHrefFor,
  crossoverHrefFor,
}: HardwareComparisonScreenProps<T>) {
  const [settings, setSettings] = useState<HardwareComparisonSettings>(initialState?.settings ?? {})
  const [metric, setMetric] = useState<HardwareMetric>(initialState?.metric ?? 'throughput')
  const [hidden, setHidden] = useState<readonly string[]>(initialState?.hidden ?? [])
  const [pointDraft, setPointDraft] = useState<string>()
  const request = useMemo(
    () => ({ scenario: initialScenario, settings }),
    [initialScenario, settings],
  )
  const currentRequest = useRef(request)
  useEffect(() => {
    currentRequest.current = request
  }, [request])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const evidenceLifetime = useRef({ request, services, listener: onEvidenceSelection })
  useEffect(() => {
    evidenceLifetime.current = { request, services, listener: onEvidenceSelection }
  }, [request, services, onEvidenceSelection])
  const [calculated, setCalculated] = useState<{
    request: Request<T>
    view: HardwareComparisonViewDto
    services: HardwareComparisonServices<T>
  }>()
  const [selectedEvidence, setSelectedEvidence] = useState<{
    selection: Extract<SupplyChainEvidenceSelection, { kind: 'gpu_recipe' }>
    services: HardwareComparisonServices<T>
  }>()
  const [outcome, setOutcome] = useState<Outcome<T>>()
  const [evidenceId, setEvidenceId] = useState<string>()
  const [applying, setApplying] = useState<string>()
  const [applyOutcome, setApplyOutcome] = useState<ApplyOutcome>()
  const estimatedHeadingId = useId()

  useEffect(() => {
    let cancelled = false
    void settle(services.compareHardware(request.scenario, request.settings)).then((result) => {
      if (cancelled) {
        return
      }
      if (result.ok) {
        setCalculated({ request, view: result.value, services })
        setOutcome({ request })
      } else {
        setOutcome({ request, error: result.error })
      }
    })
    return () => {
      cancelled = true
    }
  }, [request, services])

  useEffect(() => {
    if (selectedEvidence === undefined) return
    const selection = selectedEvidence.selection
    const ready = calculated?.request === request && calculated.services === services
    const invalidated =
      selectedEvidence.services !== services ||
      (settings.modelKey !== undefined && settings.modelKey !== selection.benchmark.modelKey) ||
      (settings.scenarioId !== undefined &&
        settings.scenarioId !== selection.benchmark.scenarioId) ||
      (settings.precision !== undefined && settings.precision !== selection.benchmark.precision) ||
      (ready &&
        calculated !== undefined &&
        !calculated.view.hardware.some(
          (row) =>
            JSON.stringify(gpuEvidenceSelection(calculated.view, row)) ===
            JSON.stringify(selection),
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
    calculated,
    settings.modelKey,
    settings.scenarioId,
    settings.precision,
    onEvidenceSelection,
  ])

  useEffect(() => {
    onStateChange?.({ metric, hidden, settings })
  }, [metric, hidden, settings, onStateChange])

  const view = calculated?.view
  const hiddenSet = useMemo(() => new Set(hidden), [hidden])
  const spec = useMemo(
    () => (view === undefined ? undefined : hardwareChartSpec(view, { metric, hidden: hiddenSet })),
    [view, metric, hiddenSet],
  )
  const updateSetting = useCallback(
    (key: keyof HardwareComparisonSettings, value: string | undefined) =>
      setSettings((current) => withEntry(current, key, value)),
    [],
  )
  const updateHardware = useCallback(
    (hardwareId: string, key: keyof HardwareSettings, value: string | boolean | undefined) =>
      setSettings((current) => {
        const hardware = withEntry(current.hardware?.[hardwareId] ?? {}, key, value)
        const all = withEntry(
          current.hardware ?? {},
          hardwareId,
          Object.keys(hardware).length === 0 ? undefined : hardware,
        )
        return withEntry(current, 'hardware', Object.keys(all).length === 0 ? undefined : all)
      }),
    [],
  )
  const pick = useCallback(
    (interactivity: number) => {
      setPointDraft(undefined)
      updateSetting('operatingPoint', String(Math.max(1, Math.round(interactivity))))
    },
    [updateSetting],
  )
  const toggleLegend = useCallback(
    (hardwareId: string, visible: boolean) =>
      setHidden((current) =>
        visible
          ? current.filter((id) => id !== hardwareId)
          : [...current.filter((id) => id !== hardwareId), hardwareId],
      ),
    [],
  )
  const closeEvidence = useCallback(() => setEvidenceId(undefined), [])
  const applyHardware = services.applyHardwareOption
  const apply = useCallback(
    async (hardwareId: string, view: HardwareComparisonViewDto) => {
      if (applyHardware === undefined || onScenarioChange === undefined) {
        return
      }
      setApplying(hardwareId)
      const origin = request
      const result = await settle(applyHardware(initialScenario, { hardwareId, settings }))
      if (!mounted.current) return
      setApplying(undefined)
      if (currentRequest.current !== origin) {
        setApplyOutcome({
          status: 'failed',
          text: '입력이나 비교 조건이 바뀌었다. 현재 조건으로 GPU를 다시 적용한다.',
        })
        return
      }
      if (!result.ok) {
        const reason = result.error.issues[0]?.message ?? result.error.message
        setApplyOutcome({ status: 'failed', text: COPY.hardwarePage.applyFailed(reason) })
        return
      }
      const {
        scenario,
        optionName,
        workloadId,
        operatingPoint,
        operatingPointSource,
        pricingConditionMismatch,
      } = result.value
      onScenarioChange(scenario)
      const workload = view.workloads.find(({ id }) => id === workloadId)?.name ?? workloadId
      // 결과 문구의 운영점은 시나리오에 저장한 운영점이다. 업무에 응답 속도 목표가 있으면, 화면의 운영점과 다를 수 있다.
      const applied =
        operatingPointSource === 'workload_target'
          ? COPY.hardwarePage.appliedAtTarget
          : COPY.hardwarePage.applied
      setApplyOutcome({
        status: 'applied',
        text: applied(optionName, workload, formatSpeed(operatingPoint)),
        ...(pricingConditionMismatch === undefined
          ? {}
          : {
              notice: COPY.hardwarePage.pricingConditionMismatch(
                PRICING_CONDITION_LABELS[pricingConditionMismatch.price] ??
                  pricingConditionMismatch.price,
                PRICING_CONDITION_LABELS[pricingConditionMismatch.scenario] ??
                  pricingConditionMismatch.scenario,
              ),
            }),
        ...(mixHrefFor === undefined ? {} : { href: mixHrefFor(scenario) }),
        ...('schemaVersion' in scenario ? {} : { linkText: '업무·조건에서 최초 기준 설정' }),
        ...(crossoverHrefFor === undefined || view.apiBaseline === undefined
          ? {}
          : {
              crossoverHref: crossoverHrefFor(scenario, {
                selfHostOptionId: result.value.optionId,
                workloadId,
                apiOptionId: view.apiBaseline.optionId,
              }),
            }),
      })
    },
    [
      applyHardware,
      initialScenario,
      mixHrefFor,
      crossoverHrefFor,
      onScenarioChange,
      request,
      settings,
    ],
  )
  const canApply = applyHardware !== undefined && onScenarioChange !== undefined
  const copy = COPY.hardwarePage
  const error = outcome?.request === request ? outcome.error : undefined
  const calculating = outcome?.request !== request

  if (view === undefined || spec === undefined || calculated === undefined) {
    return error === undefined ? (
      <p role="status">{copy.loading}</p>
    ) : (
      <CalculationFailure
        text={copy.failed(error.code, error.message)}
        error={error}
        {...(onStartWithDefault === undefined ? {} : { onStartWithDefault })}
      />
    )
  }

  const statusText = recalculationStatus(error, calculating, copy)
  const { measured, estimated } = splitHardwareRows(view.hardware)
  const conclusion = hardwareConclusionOf(view)
  const evidenceRow = view.hardware.find(({ hardwareId }) => hardwareId === evidenceId)
  const sliderMin = Math.floor(Math.min(...spec.series.map(({ range }) => range.min), 1))
  const sliderMax = Math.ceil(
    Math.max(...spec.series.map(({ range }) => range.max), Number(view.operatingPoint)),
  )
  const evidenceReady =
    calculated.request === request && calculated.services === services && error === undefined
  const selectEvidence = (
    selection: Extract<SupplyChainEvidenceSelection, { kind: 'gpu_recipe' }>,
  ) => {
    const lifetime = evidenceLifetime.current
    if (
      !evidenceReady ||
      !mounted.current ||
      lifetime.request !== request ||
      lifetime.services !== services ||
      lifetime.listener === undefined
    )
      return
    setSelectedEvidence({ selection, services })
    lifetime.listener(selection)
  }

  return (
    <div className={styles.screen}>
      <p>
        GPU 비교 조작은 참고 분석에만 사용한다.
        {canApply &&
          ' ‘조합에 적용’은 대상 업무의 대안·측정 곡선·가격·운영점을 현재 입력에 반영한다.'}
      </p>
      {view.costBasis === undefined ? null : (
        <p>
          최초 기준 설정 전의 업무 참고 비용이다. 전체 검토 금액은 업무·조건에서 기준을 확인한 뒤
          계산한다.
        </p>
      )}
      {error !== undefined && error.code !== 'INVALID_SCENARIO' ? (
        <p role="alert">{copy.failed(error.code, error.message)}</p>
      ) : null}
      <p role="status" aria-label={copy.status} className={styles.srOnly}>
        {statusText}
      </p>
      {conclusion === undefined ? null : (
        <section aria-label={copy.conclusion.label} className={styles.conclusion}>
          <p>{conclusion}</p>
        </section>
      )}
      <section aria-label={copy.conditions} className={styles.conditions}>
        {'schemaVersion' in initialScenario ? (
          <label className={styles.field}>
            <span>{copy.workloadLabel}</span>
            <select
              value={view.workloadId}
              onChange={(event) => updateSetting('workloadId', event.target.value)}
            >
              {view.workloads.map((workload) => (
                <option key={workload.id} value={workload.id}>
                  {copy.workloadOption(workload.name, formatTokens(workload.monthlyTokens))}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {'schemaVersion' in initialScenario ? (
          <label className={styles.field}>
            <span>{copy.modelLabel}</span>
            <select
              value={view.model.key}
              onChange={(event) => {
                setSettings((current) =>
                  withEntry(
                    withEntry(
                      withEntry(current, 'modelKey', event.target.value),
                      'precision',
                      undefined,
                    ),
                    'hardware',
                    undefined,
                  ),
                )
              }}
            >
              {view.models.map((model) => (
                <option key={model.key} value={model.key}>
                  {copy.modelOption(model.name, tierLabel(model.qualityTier))}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={styles.field}>
          <span>{copy.scenarioLabel}</span>
          <select
            value={settings.scenarioId ?? ''}
            onChange={(event) =>
              updateSetting(
                'scenarioId',
                event.target.value === '' ? undefined : event.target.value,
              )
            }
          >
            <option value="">{copy.scenarioAutoOption}</option>
            {view.scenarios.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>{copy.precisionLabel}</span>
          <select
            value={view.precision}
            onChange={(event) => updateSetting('precision', event.target.value)}
          >
            {view.precisions.map((precision) => (
              <option key={precision} value={precision}>
                {precision.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>{copy.priceRegionLabel}</span>
          <select
            value={view.priceRegion}
            onChange={(event) =>
              updateSetting(
                'priceRegion',
                event.target.value === 'default' ? undefined : event.target.value,
              )
            }
          >
            {PRICE_REGIONS.map((region) => (
              <option key={region} value={region}>
                {copy.priceRegionOptions[region]}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.pointField}>
          <label className={styles.field}>
            <span>{copy.operatingPointLabel}</span>
            <input
              type="number"
              inputMode="decimal"
              min={1}
              step={1}
              value={pointDraft ?? view.operatingPoint}
              onChange={(event) => {
                const text = event.target.value
                setPointDraft(text)
                updateSetting('operatingPoint', text.trim() === '' ? undefined : text.trim())
              }}
            />
          </label>
          <input
            type="range"
            aria-label={copy.operatingPointSlider}
            className={styles.slider}
            min={sliderMin}
            max={sliderMax}
            step={1}
            value={Math.round(Number(view.operatingPoint))}
            onChange={(event) => {
              setPointDraft(undefined)
              updateSetting('operatingPoint', event.target.value)
            }}
          />
        </div>
        <div className={styles.readouts}>
          <p className={styles.summaryLine}>
            {copy.conditionSummary(view.model.name, view.precision.toUpperCase(), view.scenario.id)}
          </p>
          <p>
            {(view.scenario.selection === 'input' ? copy.scenarioChosen : copy.scenarioMatch)(
              groupDigits(view.scenario.workload.inputTokens),
              groupDigits(view.scenario.workload.outputTokens),
              view.scenario.id,
              view.scenario.approximated,
            )}
          </p>
          <p>{copy.operatingPointSource[view.operatingPointSource]}</p>
          <p>{copy.priceRegionNote[view.priceRegion]}</p>
          <p>
            {copy.usageLine(
              formatTokens(view.monthlyTokens),
              formatPercent(view.utilization),
              view.headroomFactor,
              formatMoneyFull(view.operatingCostPerMonth),
            )}
          </p>
        </div>
      </section>
      <section
        aria-label={copy.panel}
        className={styles.panel}
        data-stale={calculated.request !== request}
        aria-busy={calculating}
      >
        <div className={styles.chartArea}>
          <div className={styles.chartHeader}>
            <div role="group" aria-label={copy.metricGroup} className={styles.metrics}>
              {HARDWARE_METRICS.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={metric === item}
                  className={styles.metric}
                  onClick={() => setMetric(item)}
                >
                  {copy.metrics[item]}
                </button>
              ))}
            </div>
            <span
              aria-hidden="true"
              className={statusText === '' ? styles.statusIdle : styles.status}
            >
              {statusText}
            </span>
          </div>
          <HardwareCurveChart
            spec={spec}
            {...(chartLoader === undefined ? {} : { loader: chartLoader })}
            onPick={pick}
            onLegendToggle={toggleLegend}
          />
          {spec.unpriced.length === 0 ? null : (
            <p className={styles.note}>{copy.unpriced(spec.unpriced.join(', '))}</p>
          )}
          {spec.estimateOnly.length === 0 ? null : (
            <p className={styles.note}>{copy.estimateOnly(spec.estimateOnly.join(', '))}</p>
          )}
          <div className={styles.band}>
            <h3 className={styles.bandHeading}>{copy.envelope}</h3>
            {spec.envelope.length === 0 ? (
              <p className={styles.note}>{copy.envelopeNone}</p>
            ) : (
              <ul aria-label={copy.envelope} className={styles.bandList}>
                {spec.envelope.map((band) => (
                  <li
                    key={`${band.from}-${band.to}`}
                    className={styles.bandItem}
                    data-empty={band.hardwareId === null}
                    style={
                      band.color === undefined
                        ? undefined
                        : ({ '--swatch': `var(${band.color})` } as React.CSSProperties)
                    }
                  >
                    {band.label}
                  </li>
                ))}
              </ul>
            )}
            {spec.crossings.length === 0 ? null : (
              <p className={styles.note}>
                {copy.crossings}: {spec.crossings.map(({ label }) => label).join(', ')}
              </p>
            )}
          </div>
        </div>
        <section
          aria-label={copy.values(formatSpeed(view.operatingPoint))}
          className={styles.values}
        >
          <h3 className={styles.valuesHeading}>{copy.values(formatSpeed(view.operatingPoint))}</h3>
          <p className={styles.baseline}>
            {view.apiBaseline === undefined
              ? copy.apiBaselineNone
              : copy.apiBaseline(view.apiBaseline.name, costText(view.apiBaseline.cost))}
          </p>
          {canApply ? (
            <ApplyResult outcome={applyOutcome} onDismiss={() => setApplyOutcome(undefined)} />
          ) : null}
          <ul aria-label={copy.measuredList} className={styles.rows}>
            {orderedRows(measured).map((row) => {
              const selection =
                onEvidenceSelection === undefined ? undefined : gpuEvidenceSelection(view, row)
              return (
                <HardwareValueRow
                  key={row.hardwareId}
                  row={row}
                  measurementSource={hardwareMeasurementSource(row, view.source.name)}
                  setting={settings.hardware?.[row.hardwareId] ?? {}}
                  onChange={updateHardware}
                  onShowEvidence={setEvidenceId}
                  {...(selection === undefined
                    ? {}
                    : {
                        readSelection: {
                          busy: !evidenceReady || applying !== undefined,
                          selected:
                            JSON.stringify(selectedEvidence?.selection) ===
                            JSON.stringify(selection),
                          onSelect: () => selectEvidence(selection),
                        },
                      })}
                  {...(canApply && isApplicable(row)
                    ? {
                        apply: {
                          label: copy.applyLabel(
                            row.name,
                            view.workloads.find(({ id }) => id === view.workloadId)?.name ??
                              view.workloadId,
                          ),
                          busy: applying !== undefined || calculating,
                          onApply: () => void apply(row.hardwareId, view),
                        },
                      }
                    : {})}
                />
              )
            })}
          </ul>
          {estimated.length === 0 ? null : (
            <section aria-labelledby={estimatedHeadingId} className={styles.estimated}>
              <h4 id={estimatedHeadingId} className={styles.estimatedHeading}>
                {copy.estimatedHeading}
              </h4>
              <p className={styles.note}>{copy.estimatedNote}</p>
              <ul aria-label={copy.estimatedHeading} className={styles.rows}>
                {estimated.map((row) => (
                  <HardwareValueRow
                    key={row.hardwareId}
                    row={row}
                    measurementSource={hardwareMeasurementSource(row, view.source.name)}
                    setting={settings.hardware?.[row.hardwareId] ?? {}}
                    onChange={updateHardware}
                    onShowEvidence={setEvidenceId}
                    {...(canApply && isApplicable(row)
                      ? {
                          apply: {
                            label: copy.applyLabel(
                              row.name,
                              view.workloads.find(({ id }) => id === view.workloadId)?.name ??
                                view.workloadId,
                            ),
                            busy: applying !== undefined || calculating,
                            onApply: () => void apply(row.hardwareId, view),
                          },
                        }
                      : {})}
                  />
                ))}
              </ul>
            </section>
          )}
        </section>
        <footer className={styles.sources}>
          <p>
            {copy.sourceLine(view.source.name, view.source.retrievedAt, view.source.snapshotId)}
          </p>
          <p>{copy.metricNote}</p>
          <p>{copy.priceCatalogLine(view.priceCatalog.catalogId, view.priceCatalog.sourceNote)}</p>
        </footer>
      </section>
      {evidenceRow === undefined ? null : (
        <EvidenceDrawer
          title={copy.evidenceTitle(evidenceRow.name)}
          sections={[
            {
              heading: copy.evidenceSection(formatSpeed(view.operatingPoint)),
              cost: operatingCost(evidenceRow),
              evidence: [
                ...(evidenceRow.curve === undefined ? [] : [evidenceRow.curve.evidence]),
                ...(evidenceRow.operating.status === 'out_of_range'
                  ? []
                  : evidenceRow.operating.evidence),
              ],
            },
          ]}
          record={view.record}
          onClose={closeEvidence}
        >
          <SourcesBlock row={evidenceRow} view={view} />
        </EvidenceDrawer>
      )}
    </div>
  )
}

function gpuEvidenceSelection(
  view: HardwareComparisonViewDto,
  row: HardwareRowDto,
): Extract<SupplyChainEvidenceSelection, { kind: 'gpu_recipe' }> | undefined {
  if (
    row.measurement !== 'curve' ||
    row.curve === undefined ||
    !/^[a-f0-9]{64}$/.test(view.source.contentHash) ||
    [
      view.source.snapshotId,
      view.model.key,
      view.scenario.id,
      view.precision,
      row.hardwareId,
      row.curve.id,
    ].some((value) => value.trim().length === 0)
  )
    return undefined
  const entry = row.price?.entry
  return {
    kind: 'gpu_recipe',
    benchmark: {
      snapshotId: view.source.snapshotId,
      contentHash: view.source.contentHash,
      modelKey: view.model.key,
      scenarioId: view.scenario.id,
      precision: view.precision,
      hardwareId: row.hardwareId,
      curveId: row.curve.id,
    },
    price:
      entry === undefined ||
      entry.id.trim().length === 0 ||
      view.priceCatalog.catalogId.trim().length === 0
        ? null
        : { catalogId: view.priceCatalog.catalogId, entryId: entry.id },
  }
}

/**
 * 조합에 적용할 수 있는 하드웨어다. 측정 곡선이 있고, 가격이 있으며, 운영점이 측정 범위 안이어야 한다. 추정 처리량
 * 하드웨어(A100)는 기준정보 대안이 이미 있다.
 */
function isApplicable(row: HardwareRowDto): boolean {
  return row.measurement === 'curve' && row.operating.status === 'calculated'
}

/**
 * 조합에 적용한 결과다. 상태 영역은 항상 두어 화면 낭독기가 적용 결과를 읽게 하고, 적용하지 못한 사유는 경고로
 * 표시한다. 조합 화면 링크는 문서를 다시 불러오지 않는 클라이언트 이동이므로, 주소에 기록하지 못한 시나리오도 유지한다.
 */
function ApplyResult({
  outcome,
  onDismiss,
}: {
  readonly outcome: ApplyOutcome | undefined
  readonly onDismiss: () => void
}) {
  const copy = COPY.hardwarePage
  return (
    <>
      <div role="status" aria-label={copy.applyStatus} className={styles.applyStatus}>
        {outcome?.status === 'applied' ? (
          <>
            <p>
              {outcome.text}
              {outcome.href === undefined ? null : (
                <>
                  {' '}
                  <Link href={outcome.href}>{outcome.linkText ?? copy.appliedLink}</Link>
                </>
              )}
              {outcome.crossoverHref === undefined ? null : (
                <>
                  {' '}
                  · <Link href={outcome.crossoverHref}>같은 업무·API로 전환 지점 확인</Link>
                </>
              )}
            </p>
            {outcome.notice === undefined ? null : (
              <p
                role="note"
                aria-label={copy.pricingConditionNotice}
                className={styles.applyNotice}
              >
                {outcome.notice}
              </p>
            )}
          </>
        ) : null}
      </div>
      {outcome?.status === 'failed' ? (
        <p role="alert" className={styles.applyError}>
          {outcome.text}{' '}
          <button type="button" className={styles.dismiss} onClick={onDismiss}>
            {copy.applyDismiss}
          </button>
        </p>
      ) : null}
    </>
  )
}

/** 월 비용이 낮은 순서다. 비용을 계산한 하드웨어, 가격 입력이 필요한 하드웨어, 측정 범위 밖 하드웨어의 순서다. */
function orderedRows(rows: readonly HardwareRowDto[]): HardwareRowDto[] {
  const rank = (row: HardwareRowDto) =>
    row.operating.status === 'calculated' ? 0 : row.operating.status === 'price_required' ? 1 : 2
  const total = (row: HardwareRowDto) =>
    row.operating.status === 'calculated' && row.operating.monthlyTotal !== undefined
      ? Number(row.operating.monthlyTotal.amount)
      : 0
  return rows.toSorted((left, right) => rank(left) - rank(right) || total(left) - total(right))
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoneyFull(cost.value) : '-'
}

function operatingCost(row: HardwareRowDto): CostValueDto {
  if (row.operating.status === 'calculated' && row.operating.monthlyTotal !== undefined) {
    return { status: 'calculated', value: row.operating.monthlyTotal }
  }
  return row.operating.status === 'price_required'
    ? { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] }
    : { status: 'not_applicable', reasonCode: 'OUT_OF_MEASURED_RANGE' }
}

interface HardwareValueRowProps {
  readonly row: HardwareRowDto
  /** 처리량의 측정 출처다. */
  readonly measurementSource: MeasurementSourceText
  readonly setting: HardwareSettings
  readonly onChange: (
    hardwareId: string,
    key: keyof HardwareSettings,
    value: string | boolean | undefined,
  ) => void
  readonly onShowEvidence: (hardwareId: string) => void
  readonly readSelection?: {
    readonly busy: boolean
    readonly selected: boolean
    readonly onSelect: () => void
  }
  /** 조합에 적용 버튼이다. 적용할 수 없는 하드웨어는 없다. */
  readonly apply?: {
    readonly label: string
    /**
     * 다른 적용을 처리하는 중이거나 바뀐 조작 값으로 다시 계산하는 중이면, true다. 다시 계산하는 동안 적용하면, 적용
     * 요청은 새 조작 값을 사용하지만, 화면은 이전 계산의 값을 표시하므로, 적용을 막는다.
     */
    readonly busy: boolean
    readonly onApply: () => void
  }
}

/**
 * 운영점 값 영역의 하드웨어 1종이다. 상태는 색과 함께 문구로 표시하고, 처리량의 측정 출처와 가격 출처를 행마다
 * 표시한다. 적용할 수 있는 하드웨어는 조합에 적용 버튼을 둔다.
 */
function HardwareValueRow({
  row,
  measurementSource,
  setting,
  onChange,
  onShowEvidence,
  readSelection,
  apply,
}: HardwareValueRowProps) {
  const copy = COPY.hardwarePage
  const { operating } = row
  const [quoteDraft, setQuoteDraft] = useState<string>()
  const chips: string[] = [
    row.approximated ? copy.chips.approximated : undefined,
    row.measurement === 'estimate' ? copy.chips.estimate : undefined,
    operating.status === 'price_required' ? copy.chips.priceRequired : undefined,
    row.price?.source === 'reference_estimate' ? copy.chips.reference : undefined,
  ].filter((chip) => chip !== undefined)
  return (
    <li
      data-hardware={row.hardwareId}
      data-status={operating.status}
      className={styles.row}
      style={{ '--swatch': `var(${hardwareColorToken(row.hardwareId)})` } as React.CSSProperties}
    >
      <div className={styles.rowHeader}>
        <span
          aria-hidden="true"
          className={styles.swatch}
          data-line={row.vendor === 'amd' ? 'dashed' : 'solid'}
        />
        <strong className={styles.rowName}>{row.name}</strong>
        {chips.map((chip) => (
          <span key={chip} className={styles.chip}>
            {chip}
          </span>
        ))}
        <span className={styles.rowFigures}>
          {operating.status === 'out_of_range' ? (
            <span className={styles.outOfRange}>
              {copy.outOfRange(formatSpeed(operating.range.min), formatSpeed(operating.range.max))}
            </span>
          ) : (
            <>
              <span className={styles.gpus}>
                {copy.gpuCount(groupDigits(operating.provisionedGpus))}
              </span>
              {operating.monthlyTotal === undefined ? null : (
                <span className={styles.total}>
                  {copy.perMonth(formatMoneyFull(operating.monthlyTotal as MoneyDto))}
                </span>
              )}
            </>
          )}
        </span>
      </div>
      <p className={styles.rowDetail}>
        {operating.status === 'out_of_range' ? null : (
          <span>
            {operating.throughputPerGpu === undefined
              ? copy.estimateThroughput(compactNumber(operating.monthlyThroughputPerGpu))
              : copy.throughputAt(
                  groupDigits(String(Math.round(Number(operating.throughputPerGpu)))),
                )}
            {row.gpusPerUnit === '1' ? '' : ` · ${copy.rentalUnit(row.gpusPerUnit)}`}
          </span>
        )}
        <span>
          {measurementSource.source}
          {measurementSource.measuredAt === undefined ? null : (
            <>
              {' · '}
              <span className={styles.keepLine}>{measurementSource.measuredAt}</span>
            </>
          )}
        </span>
        <span>{hardwarePriceSourceText(row) ?? copy.noPrice}</span>
      </p>
      <div className={styles.rowActions}>
        <button
          type="button"
          className={styles.evidence}
          aria-label={copy.evidenceButton(row.name)}
          onClick={() => onShowEvidence(row.hardwareId)}
        >
          {copy.evidenceShort}
        </button>
        {readSelection === undefined ? null : (
          <button
            type="button"
            className={styles.apply}
            aria-label={`${row.name} 검토 근거 선택`}
            aria-pressed={readSelection.selected}
            disabled={readSelection.busy}
            onClick={readSelection.onSelect}
          >
            검토 근거 선택
          </button>
        )}
        {apply === undefined ? null : (
          <button
            type="button"
            className={styles.apply}
            aria-label={apply.label}
            disabled={apply.busy}
            onClick={apply.onApply}
          >
            {copy.apply}
          </button>
        )}
        <details className={styles.settings}>
          <summary>{copy.priceSettings}</summary>
          {row.priceEntries.length === 0 ? null : (
            <label className={styles.field}>
              <span>{copy.priceLabel(row.name)}</span>
              <select
                value={setting.entryId ?? ''}
                onChange={(event) =>
                  onChange(
                    row.hardwareId,
                    'entryId',
                    event.target.value === '' ? undefined : event.target.value,
                  )
                }
              >
                <option value="">{copy.priceDefault}</option>
                {row.priceEntries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {copy.priceOption(
                      item.provider,
                      item.product,
                      item.pricingCondition === undefined
                        ? COPY.hardwarePage.chips.reference
                        : (PRICING_CONDITION_LABELS[item.pricingCondition] ??
                            item.pricingCondition),
                      `${item.hourlyPerGpu}`,
                      item.asiaCity === undefined ? undefined : copy.asiaCities[item.asiaCity],
                    )}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={styles.field}>
            <span>{copy.orgQuoteLabel(row.name)}</span>
            <input
              type="text"
              inputMode="decimal"
              value={quoteDraft ?? setting.orgQuote ?? ''}
              onChange={(event) => {
                const text = event.target.value
                setQuoteDraft(text)
                onChange(row.hardwareId, 'orgQuote', text.trim() === '' ? undefined : text.trim())
              }}
            />
          </label>
          {row.referenceAvailable ? (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={setting.useReference === true}
                onChange={(event) =>
                  onChange(row.hardwareId, 'useReference', event.target.checked ? true : undefined)
                }
              />
              <span>{copy.useReferenceLabel(row.name)}</span>
            </label>
          ) : null}
          {row.rentalUnits.length > 1 ? (
            <label className={styles.field}>
              <span>{copy.rentalUnitLabel(row.name)}</span>
              <select
                value={setting.gpusPerUnit ?? ''}
                onChange={(event) =>
                  onChange(
                    row.hardwareId,
                    'gpusPerUnit',
                    event.target.value === '' ? undefined : event.target.value,
                  )
                }
              >
                <option value="">{copy.rentalUnitDefault}</option>
                {row.rentalUnits.map((unit) => (
                  <option key={unit} value={unit}>
                    {copy.rentalUnit(unit)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {row.curveOptions.length > 1 ? (
            <label className={styles.field}>
              <span>{copy.curveLabel(row.name)}</span>
              <select
                value={setting.curveId ?? ''}
                onChange={(event) =>
                  onChange(
                    row.hardwareId,
                    'curveId',
                    event.target.value === '' ? undefined : event.target.value,
                  )
                }
              >
                <option value="">{copy.curveDefault}</option>
                {row.curveOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {`${curveConfigText(option)} · ${option.date}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </details>
      </div>
    </li>
  )
}

/** 근거 창의 측정과 가격 출처다. 실행 링크와 가격 페이지 주소는 https 주소일 때만 링크로 표시한다. */
function SourcesBlock({
  row,
  view,
}: {
  readonly row: HardwareRowDto
  readonly view: HardwareComparisonViewDto
}) {
  const copy = COPY.hardwarePage
  const entry = row.price?.entry
  const https = (url: string | undefined) =>
    url !== undefined && /^https:\/\/\S+$/.test(url) ? url : undefined
  const runUrl = https(row.curve?.runUrl)
  const priceUrl = https(entry?.sourceRef)
  return (
    <section className={styles.drawerSources} aria-label={copy.sourcesHeading}>
      <h3>{copy.sourcesHeading}</h3>
      <p>{copy.sourceLine(view.source.name, view.source.retrievedAt, view.source.snapshotId)}</p>
      {row.curve === undefined ? null : (
        <p>
          {copy.measuredConfig(
            curveConfigText(row.curve),
            view.precision.toUpperCase(),
            row.curve.date,
          )}
          {runUrl === undefined ? null : (
            <>
              {' · '}
              <a href={runUrl} target="_blank" rel="noreferrer noopener">
                {copy.runLink}
              </a>
            </>
          )}
        </p>
      )}
      {row.approximated ? (
        <p>
          {copy.lengthNote(
            `${groupDigits(view.scenario.workload.inputTokens)}·${groupDigits(view.scenario.workload.outputTokens)}`,
            view.scenario.id,
          )}
        </p>
      ) : null}
      <p>
        {hardwarePriceSourceText(row) ?? copy.chips.priceRequired}
        {priceUrl === undefined ? null : (
          <>
            {' · '}
            <a href={priceUrl} target="_blank" rel="noreferrer noopener">
              {copy.priceLink}
            </a>
          </>
        )}
      </p>
    </section>
  )
}

/** 값 1개를 바꾼다. 값이 없으면, 항목을 제거해 기본값으로 계산하게 한다. */
function withEntry<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined,
): T {
  const rest = Object.entries(target).filter(([name]) => name !== key)
  return Object.fromEntries(value === undefined ? rest : [...rest, [key, value]]) as T
}
