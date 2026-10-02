'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MoneyDto } from '@/application/dtos/common'
import type { CrossoverSettings, CrossoverViewDto } from '@/application/dtos/crossover-view'
import type { ScenarioInput, ThroughputInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import type { ThroughputImportDto } from '@/application/dtos/throughput-import'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { crossoverStatement } from '@/presentation/view-models/crossover-text'
import { formatTokens } from '@/presentation/view-models/format'
import { withDisplaySettings, withScenarioField } from '@/presentation/view-models/scenario-edits'
import {
  recalculationStatus,
  settle,
  type ScreenErrorDto,
} from '@/presentation/view-models/screen-result'
import { billionsToTokens, tokensToBillions } from '@/presentation/view-models/token-units'
import { CrossoverChart } from './crossover-chart'
import { CrossoverControls } from './crossover-controls'
import { CrossoverRanking } from './crossover-ranking'
import styles from './crossover-screen.module.css'
import { EvidenceDrawer } from './evidence-drawer'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import { CalculationFailure } from './scenario-gate'
import { ThroughputImport } from './throughput-import'
import { ThroughputSourceBanner } from './throughput-source-banner'

/** 전환 지점 화면이 사용하는 유스케이스다. 화면은 계산 엔진을 직접 호출하지 않는다. */
export interface CrossoverServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly analyzeCrossover: (
    input: ScenarioInput,
    settings: CrossoverSettings,
  ) => Promise<Result<CrossoverViewDto>>
  readonly importMeasurements: (
    text: string,
    releaseId: string,
  ) => Promise<Result<ThroughputImportDto>>
}

interface CrossoverScreenProps {
  readonly initialSettings?: CrossoverSettings
  readonly initialScenario: ScenarioInput
  readonly services: CrossoverServices
  /** 시나리오가 바뀔 때마다 호출한다. 측정값을 적용하면 시나리오의 처리량이 바뀐다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 처음 계산이 실패했을 때 기본 시나리오로 다시 시작한다. */
  readonly onStartWithDefault?: () => void
}

interface Request {
  readonly scenario: ScenarioInput
  readonly settings: CrossoverSettings
}

interface Calculated {
  readonly request: Request
  readonly overview: ScenarioOverviewDto
  readonly view: CrossoverViewDto
}

interface Outcome {
  readonly request: Request
  readonly error?: ScreenErrorDto
}

/** 입력 칸에 사용자가 입력한 문자열이다. 입력 전에는 계산 결과의 값을 보여준다. */
interface Drafts {
  readonly throughput?: string
  readonly operatingCost?: string
}

/**
 * 사용량별 전환 지점 화면(시안 B)이다. 넓은 화면에서는 분석 조건, 차트, 순위와 비교 결과를 한 행에 둔다. 중간 폭
 * 화면에서는 분석 조건을 위쪽 띠로 두고 차트와 순위·비교 결과를 한 행에 두며, 좁은 화면에서는 차례로 둔다. 조작
 * 값이나 시나리오가 바뀌면 유스케이스로 다시 계산하고, 계산이 끝나기 전이나 입력 오류가 있을 때는 이전 결과를
 * 이전 입력 기준이라고 표시한다.
 */
export function CrossoverScreen({
  initialScenario,
  initialSettings,
  services,
  onScenarioChange,
  onStartWithDefault,
}: CrossoverScreenProps) {
  const [edited, setRequest] = useState<Request>({
    scenario: initialScenario,
    settings: initialSettings ?? {},
  })
  // 표시 통화와 환율은 문맥 막대가 바꾸므로 저장소의 값을 사용한다. 분석 조작 값과 다른 입력은 화면의 값을 유지한다.
  const { displayCurrency, exchangeRate } = initialScenario
  const request = useMemo(() => {
    const scenario = withDisplaySettings(edited.scenario, displayCurrency, exchangeRate)
    return scenario === edited.scenario ? edited : { ...edited, scenario }
  }, [edited, displayCurrency, exchangeRate])
  const [drafts, setDrafts] = useState<Drafts>({})
  const [calculated, setCalculated] = useState<Calculated>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [evidenceOptionId, setEvidenceOptionId] = useState<string>()

  useEffect(() => {
    let cancelled = false
    // 유스케이스가 예외를 던져도 계산 중 상태에 남지 않도록 실패 결과로 바꾼다.
    void Promise.all([
      settle(services.calculateScenario(request.scenario)),
      settle(services.analyzeCrossover(request.scenario, request.settings)),
    ]).then(([overview, view]) => {
      if (cancelled) {
        return
      }
      if (overview.ok && view.ok) {
        setCalculated({ request, overview: overview.value, view: view.value })
        setOutcome({ request })
        return
      }
      setOutcome({
        request,
        error: overview.ok ? (view.ok ? undefined : view.error) : overview.error,
      })
    })
    return () => {
      cancelled = true
    }
  }, [request, services])

  const { scenario, settings } = request
  useEffect(() => {
    onScenarioChange?.(scenario)
  }, [scenario, onScenarioChange])

  const closeEvidence = useCallback(() => setEvidenceOptionId(undefined), [])
  const copy = COPY.crossoverPage
  const error = outcome?.request === request ? outcome.error : undefined
  const calculating = outcome?.request !== request

  if (calculated === undefined) {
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

  const { overview, view } = calculated
  const optionName = (optionId: string) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
  const workloadName = (workloadId: string) =>
    overview.workloads.find((workload) => workload.workloadId === workloadId)?.name ?? workloadId
  // 하드웨어 대안은 공통 처리량 가정이 아니라 업무별 측정 곡선으로 GPU 수를 산정한다.
  const hardware = overview.options.find(
    (option) => option.optionId === view.selfHostOptionId,
  )?.hardwareOption
  const statement = crossoverStatement(view, optionName, {
    measuredSelfHost: hardware !== undefined,
  })
  const updateSettings = (key: keyof CrossoverSettings, value: string | undefined) =>
    setRequest((current) => ({ ...current, settings: withSetting(current.settings, key, value) }))
  const changeThroughput = (throughput: ThroughputInput | undefined) => {
    setDrafts((current) => ({ ...current, throughput: undefined }))
    setRequest((current) => ({
      scenario: withScenarioField(current.scenario, 'throughput', throughput),
      settings: withSetting(current.settings, 'tokensPerGpuPerMonth', undefined),
    }))
  }
  const evidenceTarget = view.costsAtUsage.find((item) => item.optionId === evidenceOptionId)
  const statusText = recalculationStatus(error, calculating, copy)

  return (
    <div className={styles.screen}>
      {error !== undefined && error.code !== 'INVALID_SCENARIO' ? (
        <p role="alert">{copy.failed(error.code, error.message)}</p>
      ) : null}
      {/* 보조 기술은 aria-busy 영역의 변경을 보류할 수 있으므로, 상태 알림은 결과 영역 밖에 둔다. */}
      <p role="status" aria-label={copy.status} className={styles.srOnly}>
        {statusText}
      </p>
      <div
        className={styles.results}
        data-stale={calculated.request !== request}
        aria-busy={calculating}
      >
        <ThroughputSourceBanner
          throughput={view.throughput}
          {...(hardware === undefined
            ? {}
            : {
                hardware: {
                  sourceName: hardware.snapshot.name,
                  ...(view.measured === undefined ? {} : { measured: view.measured }),
                },
              })}
        />
        <p className={styles.scopeNote}>
          사용량·처리량·운영비 조작은 이 화면의 참고 분석에만 사용한다. 측정값 불러오기는 현재
          입력의 처리량 근거를 바꾼다.
        </p>
        <div className={styles.board}>
          <div className={styles.controls} data-area="controls">
            <CrossoverControls
              view={view}
              optionName={optionName}
              workloadName={workloadName}
              selfHostOptionId={settings.selfHostOptionId ?? view.selfHostOptionId}
              scenarioHasCurve={(scenario.throughput?.curve?.length ?? 0) > 0}
              measuredSelfHost={hardware !== undefined}
              monthlyTokens={settings.monthlyTokens ?? view.monthlyTokens}
              throughputText={
                hardware === undefined
                  ? (drafts.throughput ?? tokensToBillions(view.throughput.tokensPerGpuPerMonth))
                  : view.measured === undefined
                    ? ''
                    : tokensToBillions(view.measured.tokensPerGpuPerMonth)
              }
              operatingCostText={
                drafts.operatingCost ??
                (view.operatingCostPerMonth.status === 'calculated'
                  ? inputAmountOf(view.operatingCostPerMonth.value)
                  : '')
              }
              issues={error?.issues ?? []}
              onSelfHostChange={(optionId) => updateSettings('selfHostOptionId', optionId)}
              onUsageChange={(tokens) => updateSettings('monthlyTokens', tokens)}
              onThroughputChange={(text) => {
                setDrafts((current) => ({ ...current, throughput: text }))
                updateSettings(
                  'tokensPerGpuPerMonth',
                  text.trim() === '' ? undefined : billionsToTokens(text),
                )
              }}
              onOperatingCostChange={(text) => {
                setDrafts((current) => ({ ...current, operatingCost: text }))
                updateSettings(
                  'operatingCostPerMonth',
                  text.trim() === '' ? undefined : text.trim(),
                )
              }}
              onReset={() => {
                setDrafts({})
                setRequest((current) => ({ ...current, settings: {} }))
              }}
            />
          </div>
          <div className={styles.chart} data-area="chart">
            <CrossoverChart
              view={view}
              optionName={optionName}
              status={
                <span
                  aria-hidden="true"
                  data-status-chip=""
                  className={statusText === '' ? styles.statusIdle : styles.status}
                >
                  {statusText}
                </span>
              }
            />
          </div>
          <div className={styles.verdict} data-area="verdict">
            <CrossoverRanking
              view={view}
              heading={statement.heading}
              optionName={optionName}
              onShowEvidence={setEvidenceOptionId}
            />
            <section aria-label={copy.verdict} className={styles.statement}>
              <span className={styles.statusLabel}>{copy.verdict}</span>
              <p className={styles.headline}>{statement.headline}</p>
              <ul className={styles.sentences}>
                {statement.crossovers.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
              <p>{statement.threshold}</p>
              <p className={styles.note}>{statement.note}</p>
            </section>
            {view.record.runId === overview.record.runId ? null : (
              <p className={styles.analysisRecord}>{copy.analysisRecord(view.record.runId)}</p>
            )}
          </div>
        </div>
      </div>
      <ThroughputImport
        importMeasurements={(text) => services.importMeasurements(text, scenario.releaseId)}
        {...(scenario.throughput === undefined ? {} : { applied: scenario.throughput })}
        onApply={changeThroughput}
        onClear={() => changeThroughput(undefined)}
      />
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          title={copy.evidenceTitle(optionName(evidenceTarget.optionId))}
          sections={[
            {
              heading: copy.evidenceSection(formatTokens(view.monthlyTokens)),
              cost: evidenceTarget.cost,
              evidence: evidenceTarget.evidence,
            },
          ]}
          record={view.record}
          names={evidenceSubjectNames(overview)}
          onClose={closeEvidence}
        />
      )}
    </div>
  )
}

/** 조작 값 하나를 바꾼다. 값이 없으면 조작 값을 빼서 기본값으로 계산하게 한다. */
function withSetting(
  settings: CrossoverSettings,
  key: keyof CrossoverSettings,
  value: string | undefined,
): CrossoverSettings {
  const rest = Object.entries(settings).filter(([name]) => name !== key)
  return Object.fromEntries(value === undefined ? rest : [...rest, [key, value]])
}

/** 입력 칸에 표시하는 금액이다. 표시 통화로 환산한 금액이면 환산 전 금액(입력 통화)을 사용한다. */
function inputAmountOf(money: MoneyDto): string {
  return (money.original ?? money).amount
}
