'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ExperimentResultDto, ExperimentsViewDto } from '@/application/dtos/experiments-view'
import {
  EXPERIMENT_SETTING_KEYS,
  type ScenarioInput,
  type ImprovementPreview,
} from '@/application/dtos/scenario-input'
import { adoptedImprovementLines } from '@/presentation/view-models/adopted-improvements'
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
import { CostValueCell } from './cost-value-cell'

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
  readonly onPreviewChange?: (input: ScenarioInput, view: ExperimentsViewDto) => void
  readonly onAdopt?: (
    input: ScenarioInput,
    preview: ImprovementPreview,
    isCurrent: () => boolean,
  ) => Promise<void>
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
  onPreviewChange,
  onAdopt,
}: ExperimentsScreenProps) {
  const [edited, setEdited] = useState<ScenarioInput>(initialScenario)
  // 원본 조건은 저장소의 최신 입력을 사용하고, 조작 중인 실험 설정만 화면에서 유지한다.
  const scenario = useMemo(
    () => ({ ...initialScenario, experiments: edited.experiments }),
    [initialScenario, edited.experiments],
  )
  const [calculated, setCalculated] = useState<Calculated>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [evidenceTarget, setEvidenceTarget] = useState<ExperimentEvidenceTarget>()
  const [adoptingInput, setAdoptingInput] = useState<ScenarioInput>()
  const adopting = adoptingInput === scenario
  const [adoptionError, setAdoptionError] = useState<{
    readonly input: ScenarioInput
    readonly message: string
  }>()
  const currentInput = useRef<ScenarioInput | undefined>(scenario)
  useEffect(() => {
    currentInput.current = scenario
    return () => {
      currentInput.current = undefined
    }
  }, [scenario])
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
  useEffect(() => {
    if (calculated?.scenario === scenario) onPreviewChange?.(scenario, calculated.view)
  }, [calculated, scenario, onPreviewChange])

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
      <section aria-label="개선안 채택" className={styles.adoption}>
        <p className={styles.adoptionStatus}>
          {scenario.adoptedImprovements === undefined
            ? '아직 채택한 규칙이 없다. 미리보기는 현재 견적을 바꾸지 않는다.'
            : '채택한 규칙을 원본 수요에 한 번 적용한 현재안이다.'}
        </p>
        {scenario.adoptedImprovements === undefined ? null : (
          <ul>
            {adoptedImprovementLines(scenario.adoptedImprovements, workloadName, optionName).map(
              (line) => (
                <li key={line}>{line}</li>
              ),
            )}
          </ul>
        )}
        {view.combined?.baselineDifference === undefined ? null : (
          <p>
            원래 기준안 대비 전체 차이:{' '}
            <CostValueCell cost={view.combined.baselineDifference} signed /> · 현재안 대비 추가
            차이: <CostValueCell cost={view.combined.difference} signed />
          </p>
        )}
        {onAdopt === undefined ? null : (
          <button
            type="button"
            className={styles.adopt}
            disabled={stale || adopting || view.adoption === undefined}
            onClick={() => {
              if (view.adoption === undefined || stale || adopting) return
              const expectedInput = scenario
              setAdoptingInput(expectedInput)
              setAdoptionError(undefined)
              void onAdopt(
                expectedInput,
                view.adoption,
                () => currentInput.current === expectedInput,
              )
                .catch((cause: unknown) => {
                  if (currentInput.current === expectedInput)
                    setAdoptionError({
                      input: expectedInput,
                      message: cause instanceof Error ? cause.message : '개선안을 채택하지 못했다.',
                    })
                })
                .finally(() => {
                  if (currentInput.current !== undefined)
                    setAdoptingInput((current) => (current === expectedInput ? undefined : current))
                })
            }}
          >
            개선안 채택
          </button>
        )}
        {view.combined?.cumulative.status === 'unknown' ? (
          <p>가격·측정·적용 조건을 확인한 뒤 개선안을 채택한다.</p>
        ) : null}
        {adoptionError?.input === scenario ? <p role="alert">{adoptionError.message}</p> : null}
      </section>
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
