'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Result } from '@/application/errors'
import type { MixViewDto } from '@/application/dtos/mix-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { COPY } from '@/presentation/copy'
import { periodRangeLabel } from '@/presentation/view-models/format'
import { withDisplaySettings } from '@/presentation/view-models/scenario-edits'
import {
  recalculationStatus,
  settle,
  type ScreenErrorDto,
} from '@/presentation/view-models/screen-result'
import {
  cellEvidence,
  totalsEvidence,
  type TotalsTarget,
} from '@/presentation/view-models/totals-evidence'
import { ConditionTable } from './condition-table'
import { Panel } from './dashboard-grid'
import { CalculationFailure } from './scenario-gate'
import { EvidenceDrawer } from './evidence-drawer'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import styles from './mix-builder.module.css'
import { MixMatrix } from './mix-matrix'
import { MixSummary } from './mix-summary'
import { OptionConditionsDrawer } from './option-conditions-drawer'

/** 조합 화면이 사용하는 유스케이스다. 화면은 계산 엔진을 직접 호출하지 않는다. */
export interface MixServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly buildDeploymentMix: (input: ScenarioInput) => Promise<Result<MixViewDto>>
}

interface MixBuilderProps {
  readonly initialScenario: ScenarioInput
  readonly services: MixServices
  /** 시나리오가 바뀔 때마다 호출한다. 공유 링크와 주소를 갱신하는 데 사용한다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 처음 계산이 실패했을 때 기본 시나리오로 다시 시작한다. */
  readonly onStartWithDefault?: () => void
}

interface Calculated {
  readonly scenario: ScenarioInput
  readonly overview: ScenarioOverviewDto
  readonly view: MixViewDto
}

interface Outcome {
  readonly scenario: ScenarioInput
  readonly error?: ScreenErrorDto
}

interface EvidenceTarget {
  readonly workloadId: string
  readonly optionId: string
}

/**
 * 업무별 배포 방식 조합 화면(시안 C)이다. 넓은 화면에서는 조합 표와 계산 조건을 왼쪽에, 선택 조합 합계를 오른쪽에
 * 고정해 표시한다. 입력이 바뀌면 유스케이스로 다시 계산하고, 계산이 끝나기 전이나 입력 오류가 있을 때는 이전 결과를
 * 이전 입력 기준이라고 표시한다. 이전 금액을 새 결과처럼 보여주지 않는다.
 */
export function MixBuilder({
  initialScenario,
  services,
  onScenarioChange,
  onStartWithDefault,
}: MixBuilderProps) {
  const [edited, setScenario] = useState(initialScenario)
  // 표시 통화와 환율은 문맥 막대가 바꾸므로 저장소의 값을 사용하고, 다른 입력은 화면에서 바꾼 값을 사용한다.
  const { displayCurrency, exchangeRate } = initialScenario
  const scenario = useMemo(
    () => withDisplaySettings(edited, displayCurrency, exchangeRate),
    [edited, displayCurrency, exchangeRate],
  )
  const [calculated, setCalculated] = useState<Calculated>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [evidenceTarget, setEvidenceTarget] = useState<EvidenceTarget | TotalsTarget>()
  const [conditionsOptionId, setConditionsOptionId] = useState<string>()

  useEffect(() => {
    let cancelled = false
    // 유스케이스가 예외를 던져도 계산 중 상태에 남지 않도록 실패 결과로 바꾼다.
    void Promise.all([
      settle(services.calculateScenario(scenario)),
      settle(services.buildDeploymentMix(scenario)),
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

  const closeEvidence = useCallback(() => setEvidenceTarget(undefined), [])
  const closeConditions = useCallback(() => setConditionsOptionId(undefined), [])
  const error = outcome?.scenario === scenario ? outcome.error : undefined
  const calculating = outcome?.scenario !== scenario

  if (calculated === undefined) {
    return error === undefined ? (
      <p role="status">{COPY.mixPage.loading}</p>
    ) : (
      <CalculationFailure
        text={COPY.mixPage.failed(error.code, error.message)}
        error={error}
        {...(onStartWithDefault === undefined ? {} : { onStartWithDefault })}
      />
    )
  }

  const { overview, view } = calculated
  const stale = calculated.scenario !== scenario
  const statusText = recalculationStatus(error, calculating, COPY.mixPage)
  const conditionsOption = overview.options.find((option) => option.optionId === conditionsOptionId)
  return (
    <div className={styles.screen}>
      <p
        role="status"
        aria-label={COPY.mixPage.status}
        className={statusText === '' ? styles.statusIdle : styles.statusText}
      >
        {statusText}
      </p>
      {error !== undefined && error.code !== 'INVALID_SCENARIO' ? (
        <p role="alert" className={styles.failure}>
          {COPY.mixPage.failed(error.code, error.message)}
        </p>
      ) : null}
      <div className={styles.layout}>
        <aside className={styles.summary} data-stale={stale} aria-busy={calculating}>
          <div className={styles.sticky} data-area="mix-summary">
            <Panel>
              <MixSummary
                view={view}
                options={overview.options}
                workloads={overview.workloads}
                periods={overview.periods}
                onShowEvidence={setEvidenceTarget}
              />
            </Panel>
          </div>
        </aside>
        <div
          className={styles.results}
          data-testid="mix-results"
          data-stale={stale}
          aria-busy={calculating}
        >
          <Panel>
            <MixMatrix
              workloads={overview.workloads}
              options={overview.options}
              cells={view.cells}
              comparability={view.comparability}
              onSelect={(workloadId, optionId) =>
                setScenario({
                  ...scenario,
                  selection: { ...scenario.selection, [workloadId]: optionId },
                })
              }
              onShowEvidence={(workloadId, optionId) => setEvidenceTarget({ workloadId, optionId })}
              onShowConditions={setConditionsOptionId}
            />
          </Panel>
        </div>
        <div className={styles.conditions}>
          <ConditionTable
            scenario={scenario}
            overview={overview}
            issues={error?.issues ?? []}
            onChange={setScenario}
          />
        </div>
      </div>
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          {...evidenceProps(calculated, evidenceTarget)}
          record={view.record}
          names={evidenceSubjectNames(overview)}
          onClose={closeEvidence}
        />
      )}
      {conditionsOption === undefined ? null : (
        <OptionConditionsDrawer
          option={conditionsOption}
          onClose={closeConditions}
          workloadName={(workloadId) =>
            overview.workloads.find((workload) => workload.workloadId === workloadId)?.name ??
            workloadId
          }
        />
      )}
    </div>
  )
}

function evidenceProps({ overview, view }: Calculated, target: EvidenceTarget | TotalsTarget) {
  if (typeof target === 'string') {
    return totalsEvidence(view, target, {
      period: (periodId) =>
        overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
      option: (optionId) =>
        overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
      range: periodRangeLabel(overview.periods),
    })
  }
  return cellEvidence(view, target.workloadId, target.optionId, {
    period: (periodId) =>
      overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
    option: (optionId) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    workload: (workloadId) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
  })
}
