'use client'

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { ExperimentResultDto, ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { EXPERIMENT_SETTING_KEYS, type ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import {
  withExperimentEnabled,
  withExperimentValue,
  withExperimentWorkload,
} from '@/presentation/view-models/experiment-edits'
import {
  experimentEvidence,
  type ExperimentEvidenceTarget,
} from '@/presentation/view-models/experiment-evidence'
import { impactText, selectable } from '@/presentation/view-models/experiment-text'
import { periodRangeLabel, periodSpanLabel } from '@/presentation/view-models/format'
import { withDisplaySettings } from '@/presentation/view-models/scenario-edits'
import {
  recalculationStatus,
  settle,
  type ScreenErrorDto,
} from '@/presentation/view-models/screen-result'
import { EvidenceDrawer } from './evidence-drawer'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import { ExperimentCard } from './experiment-card'
import { ExperimentEffectChart } from './experiment-effect-chart'
import { ExperimentTotals } from './experiment-totals'
import { ExperimentWorkloadTable } from './experiment-workload-table'
import styles from './experiments-screen.module.css'
import { CalculationFailure } from './scenario-gate'

/** 비용 절감 실험 화면이 사용하는 유스케이스다. 화면은 계산 엔진을 직접 호출하지 않는다. */
export interface ExperimentsServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly runExperiments: (input: ScenarioInput) => Promise<Result<ExperimentsViewDto>>
}

interface ExperimentsScreenProps {
  readonly initialScenario: ScenarioInput
  readonly services: ExperimentsServices
  /** 시나리오가 바뀔 때마다 호출한다. 실험 설정은 시나리오에 함께 기록한다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 처음 계산이 실패했을 때 기본 시나리오로 다시 시작한다. */
  readonly onStartWithDefault?: () => void
}

interface Calculated {
  readonly scenario: ScenarioInput
  readonly overview: ScenarioOverviewDto
  readonly view: ExperimentsViewDto
}

interface Outcome {
  readonly scenario: ScenarioInput
  readonly error?: ScreenErrorDto
}

/** 실험을 처음 켤 때 고르는 업무다. 원래 요청이나 모델 구성 실험으로 나눈 요청에 적용할 수 있는 업무다. */
function applicableWorkloadIds(result: ExperimentResultDto): string[] {
  return result.applicability.filter(selectable).map((item) => item.workloadId)
}

/**
 * 비용 절감 실험 화면이다. 맨 위에 기준 시나리오와 결합 결과의 지표를 두고, 넓은 화면에서는 실험 설정과 실험 효과를
 * 한 행에 두고, 실험 설정을 내려 보는 동안 실험 효과를 문맥 막대 아래에 고정한다. 매우 넓은 화면에서는 실험 카드를
 * 2열로 둔다. 좁은 화면에서는 실험 설정, 실험 효과 순서로 둔다. 실험 설정이 바뀌면 유스케이스로 다시 계산하고,
 * 계산이 끝나기 전에는 이전 결과를 이전 입력 기준이라고 표시한다. 입력 칸은 편집 중인 값을 바로 표시한다.
 */
export function ExperimentsScreen({
  initialScenario,
  services,
  onScenarioChange,
  onStartWithDefault,
}: ExperimentsScreenProps) {
  const [edited, setEdited] = useState<ScenarioInput>(initialScenario)
  // 표시 통화와 환율은 문맥 막대가 바꾸므로 저장소의 값을 사용한다. 실험 설정은 화면의 값을 유지한다.
  const { displayCurrency, exchangeRate } = initialScenario
  const scenario = useMemo(
    () => withDisplaySettings(edited, displayCurrency, exchangeRate),
    [edited, displayCurrency, exchangeRate],
  )
  const [calculated, setCalculated] = useState<Calculated>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [evidenceTarget, setEvidenceTarget] = useState<ExperimentEvidenceTarget>()
  const closeEvidence = useCallback(() => setEvidenceTarget(undefined), [])
  const settingsId = useId()
  const effectsId = useId()
  const impactsId = useId()

  useEffect(() => {
    let cancelled = false
    // 유스케이스가 예외를 던져도 계산 중 상태에 남지 않도록 실패 결과로 바꾼다.
    void Promise.all([
      settle(services.calculateScenario(scenario)),
      settle(services.runExperiments(scenario)),
    ]).then(([overview, view]) => {
      if (cancelled) {
        return
      }
      if (overview.ok && view.ok) {
        setCalculated({ scenario, overview: overview.value, view: view.value })
        setOutcome({ scenario })
        return
      }
      setOutcome({
        scenario,
        error: overview.ok ? (view.ok ? undefined : view.error) : overview.error,
      })
    })
    return () => {
      cancelled = true
    }
  }, [scenario, services])

  useEffect(() => {
    onScenarioChange?.(scenario)
  }, [scenario, onScenarioChange])

  const copy = COPY.experimentsPage
  const error = outcome?.scenario === scenario ? outcome.error : undefined
  const calculating = outcome?.scenario !== scenario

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
  const stale = calculated.scenario !== scenario
  const rangeLabel = periodSpanLabel(overview.periods)
  const optionName = (optionId: string) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
  const workloadName = (workloadId: string) =>
    overview.workloads.find((workload) => workload.workloadId === workloadId)?.name ?? workloadId
  const workloadOrder = overview.workloads.map((workload) => workload.workloadId)
  const statusText = recalculationStatus(error, calculating, copy)
  const combinedImpacts =
    view.combined?.scopes.flatMap((scope) =>
      scope.impacts.map((impact) => ({ kind: scope.kind, impact })),
    ) ?? []

  return (
    <div className={styles.screen}>
      {/* 실험 값의 입력 오류는 실험 카드가 표시한다. 시나리오 입력 규칙을 벗어난 오류는 항목과 함께 알린다. */}
      {error === undefined ? null : (
        <CalculationFailure text={copy.failed(error.code, error.message)} error={error} />
      )}
      {/* 보조 기술은 aria-busy 영역의 변경을 보류할 수 있으므로, 상태 알림은 결과 영역 밖에 둔다. */}
      <p role="status" aria-label={copy.status} className={styles.srOnly}>
        {statusText}
      </p>
      <div className={styles.totals} data-stale={stale}>
        <ExperimentTotals view={view} rangeLabel={rangeLabel} onShowEvidence={setEvidenceTarget} />
      </div>
      <div className={styles.results}>
        <div className={styles.board}>
          <section aria-labelledby={settingsId} className={styles.settings} data-area="settings">
            <div className={styles.head}>
              <h2 id={settingsId} className={styles.heading}>
                {COPY.experiments.settings}
              </h2>
            </div>
            <p className={styles.hint}>{COPY.experiments.settingsHint}</p>
            <div className={styles.cards}>
              {view.experiments.map((result) => (
                <ExperimentCard
                  key={result.kind}
                  result={result}
                  settings={scenario.experiments?.[EXPERIMENT_SETTING_KEYS[result.kind]]}
                  pricingCondition={scenario.pricingCondition}
                  options={overview.options}
                  gpuBase={view.gpuBase}
                  stale={stale}
                  workloadName={workloadName}
                  optionName={optionName}
                  onShowEvidence={() => setEvidenceTarget({ kind: result.kind })}
                  onToggle={(enabled) =>
                    setEdited((current) =>
                      withExperimentEnabled(
                        current,
                        result.kind,
                        enabled,
                        applicableWorkloadIds(result),
                      ),
                    )
                  }
                  onValueChange={(field, value) =>
                    setEdited((current) => withExperimentValue(current, result.kind, field, value))
                  }
                  onWorkloadChange={(workloadId, checked) =>
                    setEdited((current) =>
                      withExperimentWorkload(
                        current,
                        result.kind,
                        workloadId,
                        checked,
                        workloadOrder,
                      ),
                    )
                  }
                />
              ))}
            </div>
          </section>
          <section
            aria-labelledby={effectsId}
            className={styles.effects}
            data-area="effects"
            data-stale={stale}
            aria-busy={calculating}
          >
            <div className={styles.head}>
              <h2 id={effectsId} className={styles.heading}>
                {COPY.experiments.effects}
              </h2>
              <span
                aria-hidden="true"
                data-status-chip=""
                className={statusText === '' ? styles.statusIdle : styles.status}
              >
                {statusText}
              </span>
            </div>
            <ExperimentEffectChart
              view={view}
              rangeLabel={rangeLabel}
              onShowEvidence={setEvidenceTarget}
            />
            <ExperimentWorkloadTable
              view={view}
              workloadName={workloadName}
              onShowEvidence={(workloadId) => setEvidenceTarget({ workloadId })}
            />
            {view.combined === undefined ? null : (
              <div className={styles.impacts}>
                <h3 id={impactsId} className={styles.subheading}>
                  {COPY.experiments.combinedImpactsTitle}
                </h3>
                {combinedImpacts.length === 0 ? (
                  <p className={styles.note}>{COPY.experiments.impactsNone}</p>
                ) : (
                  <ul aria-labelledby={impactsId} className={styles.impactList}>
                    {combinedImpacts.map(({ kind, impact }, index) => (
                      <li key={`${kind}:${index}`}>
                        <span className={styles.impactKind}>
                          {COPY.experiments.names[kind] ?? kind}
                        </span>
                        {impactText(impact, workloadName, optionName)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {view.record.runId === overview.record.runId ? null : (
              <p className={styles.record}>{copy.record(view.record.runId)}</p>
            )}
          </section>
        </div>
      </div>
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          {...experimentEvidence(view, evidenceTarget, {
            period: (periodId) =>
              overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
            option: optionName,
            range: periodRangeLabel(overview.periods),
            workload: workloadName,
          })}
          record={view.record}
          names={evidenceSubjectNames(overview)}
          onClose={closeEvidence}
        />
      )}
    </div>
  )
}
