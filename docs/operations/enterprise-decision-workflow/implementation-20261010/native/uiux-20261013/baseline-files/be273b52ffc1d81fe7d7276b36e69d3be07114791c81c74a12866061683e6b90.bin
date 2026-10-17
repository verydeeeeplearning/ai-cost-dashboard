'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useState } from 'react'
import type { DecisionSummaryDto, SelectionChangeDto } from '@/application/dtos/decision-summary'
import type { MixViewDto } from '@/application/dtos/mix-view'
import type { BudgetInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import type { Result } from '@/application/errors'
import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import {
  formatMagnitude,
  formatMoney,
  periodRangeLabel,
  periodSpanLabel,
} from '@/presentation/view-models/format'
import { withScenarioField } from '@/presentation/view-models/scenario-edits'
import {
  settle,
  type ScreenErrorDto,
  type ScreenResult,
} from '@/presentation/view-models/screen-result'
import { reportBrief } from '@/presentation/view-models/report-view'
import {
  recommendedBasisOf,
  withSelectionChanges,
  type RecommendedBasis,
} from '@/presentation/view-models/summary-basis'
import { statementContextOf } from '@/presentation/view-models/statement-text'
import {
  summaryEvidence,
  type SummaryEvidenceTarget,
} from '@/presentation/view-models/summary-evidence'
import { AssumptionList } from './assumption-list'
import { BudgetEditor } from './budget-editor'
import { ComparabilityChecklist } from './comparability-checklist'
import { CostValueCell, MoneyAmount } from './cost-value-cell'
import { DashboardRow, Panel } from './dashboard-grid'
import { DecisionCard } from './decision-card'
import styles from './decision-summary-screen.module.css'
import toggleStyles from './view-mode-toggle.module.css'
import { EvidenceButton } from './evidence-button'
import { EvidenceDrawer } from './evidence-drawer'
import { ExampleNotice } from './example-notice'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import { PresentationSummary } from './presentation-summary'
import { KpiStrip } from './kpi-strip'
import { PeriodCostChart } from './period-cost-chart'
import {
  RecommendedMixPanel,
  SavingsOpportunityList,
  recommendationNote,
} from './recommended-mix-panel'
import { CalculationFailure } from './scenario-gate'
import { ScrollRegion } from './scroll-region'
import { SensitivityChart } from './sensitivity-chart'
import summaryCard from './summary-card.module.css'
import { TippingPointCard } from './tipping-point-card'
import { ViewModeToggle } from './view-mode-toggle'

/** 의사결정 요약 화면이 사용하는 유스케이스다. */
export interface SummaryServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly composeDecisionSummary: (input: ScenarioInput) => Promise<Result<DecisionSummaryDto>>
  /** 합계 금액의 근거(대안별 기간 금액과 산식)와 기간별 비용 차트의 데이터를 가져온다. */
  readonly buildDeploymentMix: (input: ScenarioInput) => Promise<Result<MixViewDto>>
}

/** 공유 링크로 복원하는 화면 상태다. */
export interface SummaryViewState {
  readonly viewMode: ViewMode
}

interface DecisionSummaryScreenProps {
  readonly scenario: ScenarioInput
  readonly services: SummaryServices
  readonly initialViewMode?: ViewMode
  /** 보기를 바꿀 때마다 호출한다. 공유 저장소와 주소를 갱신하는 데 사용한다. */
  readonly onStateChange?: (state: SummaryViewState) => void
  /** 예산이나 선택 조합을 바꾸면, 호출한다. 지정하지 않으면, 예산 입력과 추천 조합 적용을 할 수 없다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 가정을 바꾸는 화면(업무별 조합)의 주소다. */
  readonly editHref?: string
  /** 처음 계산이 실패했을 때 기본 시나리오로 다시 시작한다. */
  readonly onStartWithDefault?: () => void
}

/** 시나리오 1개의 개요, 요약, 조합 결과다. */
interface Calculated {
  readonly overview: ScenarioOverviewDto
  readonly summary: DecisionSummaryDto
  readonly mix: MixViewDto
}

/**
 * 요약 화면의 계산 결과다. 선택 조합의 결과는 항상 있고, 추천 조합이 선택 조합보다 저렴하면 추천 조합 기준의 결과와
 * 계산 입력이 함께 있다.
 */
interface Loaded {
  readonly selected: Calculated
  readonly recommended?: Calculated & { readonly basis: RecommendedBasis }
}

/** 시나리오 1개를 계산한다. 유스케이스가 예외를 던져도 계산 중 상태에 남지 않도록 실패 결과로 바꾼다. */
async function calculate(
  services: SummaryServices,
  scenario: ScenarioInput,
): Promise<ScreenResult<Calculated>> {
  const [overview, summary, mix] = await Promise.all([
    settle(services.calculateScenario(scenario)),
    settle(services.composeDecisionSummary(scenario)),
    settle(services.buildDeploymentMix(scenario)),
  ])
  if (!overview.ok) return overview
  if (!summary.ok) return summary
  if (!mix.ok) return mix
  return { ok: true, value: { overview: overview.value, summary: summary.value, mix: mix.value } }
}

/** 추천 조합이 더 저렴하면 추천 조합 기준으로 다시 계산한다. 추천 조합이 없거나 계산에 실패하면 반환하지 않는다. */
async function calculateRecommended(
  services: SummaryServices,
  scenario: ScenarioInput,
  selected: Calculated,
): Promise<Loaded['recommended']> {
  const basis = recommendedBasisOf(scenario, selected.summary.recommendedMix)
  if (basis === undefined) return undefined
  const result = await calculate(services, basis.scenario)
  return result.ok ? { ...result.value, basis } : undefined
}

/** 누적 비용의 표시 문자열이다. 산정하지 못하면 산정 불가 문구를 사용한다. */
function cumulativeText(summary: DecisionSummaryDto): string {
  return summary.budget.cumulative.status === 'calculated'
    ? formatMoney(summary.budget.cumulative.value)
    : COPY.summaryPage.unknownTotal
}

/**
 * 의사결정 요약 화면(시안 A)이다. 핵심 지표를 맨 위에 두고, 선택 조합의 결론과 결론이 달라지는 조건, 추천 조합과
 * 절감 기회, 기간별 비용과 가정별 영향 차트를 탭 없이 차례로 보여준다. 검토 보기에서는 비교 조건 점검, 기간별 표,
 * 가정 표, 근거 보기까지 보여준다. 두 보기는 같은 계산 결과를 사용한다.
 */
export function DecisionSummaryScreen(props: DecisionSummaryScreenProps) {
  const { scenario, services, onStateChange, onScenarioChange, onStartWithDefault } = props
  const [loaded, setLoaded] = useState<Loaded>()
  const [error, setError] = useState<ScreenErrorDto>()
  const [viewMode, setViewMode] = useState<ViewMode>(props.initialViewMode ?? 'review')
  const [evidenceTarget, setEvidenceTarget] = useState<SummaryEvidenceTarget>()
  // 추천 조합 기준 결과가 있을 때 선택 조합 기준 보기를 선택했는지 여부다. 주소와 저장 형식에는 기록하지 않는다.
  const [showSelected, setShowSelected] = useState(false)
  const [editingBudget, setEditingBudget] = useState(false)
  // 추천 조합이나 절감 기회를 적용하기 전의 시나리오, 누적 비용, 표시 기준이다. 되돌리기에 사용한다.
  const [applied, setApplied] = useState<{
    readonly previous: ScenarioInput
    readonly total: string
    readonly showSelected: boolean
  }>()
  const closeEvidence = useCallback(() => setEvidenceTarget(undefined), [])

  useEffect(() => {
    let cancelled = false
    // 먼저 선택 조합을 계산하고, 추천 조합이 더 저렴하면 추천 조합의 시나리오로 한 번 더 계산한다. 추천 조합 계산이
    // 실패하면 선택 조합 기준으로 표시한다.
    void (async () => {
      const selected = await calculate(services, scenario)
      if (cancelled) return
      if (!selected.ok) {
        setError(selected.error)
        return
      }
      const recommended = await calculateRecommended(services, scenario, selected.value)
      if (cancelled) return
      setLoaded({ selected: selected.value, ...(recommended === undefined ? {} : { recommended }) })
      setError(undefined)
    })()
    return () => {
      cancelled = true
    }
  }, [scenario, services])

  useEffect(() => {
    onStateChange?.({ viewMode })
  }, [viewMode, onStateChange])

  if (loaded === undefined) {
    return error === undefined ? (
      <p role="status">{COPY.summaryPage.loading}</p>
    ) : (
      <CalculationFailure
        text={COPY.summaryPage.failed(error.code, error.message)}
        error={error}
        {...(onStartWithDefault === undefined ? {} : { onStartWithDefault })}
      />
    )
  }

  const { selected, recommended } = loaded
  // 추천 조합이 더 저렴하면 결론, 필요 예산, 핵심 지표, 차트, 표, 근거를 추천 조합 기준으로 표시한다. 추천 조합과
  // 절감 기회 패널은 현재 선택 조합과의 차이를 설명하므로 선택 조합 기준 결과를 사용한다.
  const shownRecommended = showSelected ? undefined : recommended
  const { overview, summary, mix } = shownRecommended ?? selected
  // 보고서·승인 기준인 현재 선택 조합의 누적 비용 문구다.
  const selectedTotal = cumulativeText(selected.summary)
  // 문구의 주어를 전달하는 속성이다. 선택 조합 기준이면 각 문구의 기본 주어(선택 조합)를 사용한다.
  const subjectProp =
    shownRecommended === undefined ? {} : { subject: COPY.summaryPage.basis.recommendedSubject }
  // 요약 화면은 배포 방식 선택의 결론 1개를 표시한다. 질문 3개의 결론은 보고서와 JSON 호환을 위해 DTO에 유지한다.
  const statement = summary.statements.find((item) => item.questionType === 'deployment_mix')
  // 결론 판 아래쪽의 추천 조합 설명이다. 가정 범위는 핵심 지표의 필요 예산 칸에 표시하므로 결론 판에 반복하지 않는다.
  const recommendation = recommendationNote(summary.recommendedMix)
  const context = { ...statementContextOf(summary, overview), ...subjectProp }
  const range = periodRangeLabel(overview.periods)
  const periodLabel = (periodId: string) =>
    overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId
  const span = periodSpanLabel(overview.periods)
  const budgets = summary.budget.periods.flatMap((period) =>
    period.budgetVariance === undefined
      ? []
      : [{ periodId: period.periodId, budget: period.budgetVariance.budget }],
  )
  const applyBudget = (budget: BudgetInput | undefined) => {
    setEditingBudget(false)
    onScenarioChange?.(withScenarioField(scenario, 'budget', budget))
  }
  const canEditBudget = onScenarioChange !== undefined
  const applySelection =
    onScenarioChange === undefined
      ? undefined
      : (changes: readonly SelectionChangeDto[]) => {
          setApplied({ previous: scenario, total: selectedTotal, showSelected })
          setShowSelected(false)
          onScenarioChange(withSelectionChanges(scenario, changes))
        }

  // 다시 계산하지 못하면 이전 입력 기준 결과를 그대로 두므로, 결과가 현재 입력 기준이 아니라는 사실을 알린다.
  const failure =
    error === undefined ? null : (
      <p role="alert" className={styles.failure}>
        {COPY.summaryPage.failed(error.code, error.message)} {COPY.staleResult}
      </p>
    )
  const toolbar = (
    <div className={styles.toolbar}>
      <div className={styles.notices}>
        {/* 발표 보기에서는 기준 안내를 표시하지 않는다. 기준은 발표 요약의 기준 문장으로 알린다. */}
        {viewMode === 'presentation' ? null : (
          <BasisNotice
            selected={selected.summary}
            recommended={recommended}
            showSelected={showSelected}
          />
        )}
        {/* 조합을 적용한 결과를 알리는 영역이다. 화면 낭독기가 변경을 읽도록 내용이 없어도 영역을 유지한다. */}
        <p role="status" className={styles.notice} data-testid="selection-applied">
          {applied === undefined ? null : (
            <>
              {COPY.summaryPage.applied(applied.total)}{' '}
              <button
                type="button"
                className={styles.undo}
                onClick={() => {
                  onScenarioChange?.(applied.previous)
                  setShowSelected(applied.showSelected)
                  setApplied(undefined)
                }}
              >
                {COPY.summaryPage.undo}
              </button>
            </>
          )}
        </p>
      </div>
      <div className={styles.controls}>
        {recommended === undefined || viewMode === 'presentation' ? null : (
          <BasisToggle showSelected={showSelected} onChange={setShowSelected} />
        )}
        <ViewModeToggle value={viewMode} onChange={setViewMode} />
        {props.editHref === undefined ? null : (
          <Link className={styles.link} href={props.editHref}>
            {COPY.summaryPage.editAssumptions}
          </Link>
        )}
      </div>
    </div>
  )

  // 발표 보기는 결론, 승인 대상, 필요 예산과 가정 범위, 기준안 대비 예상 비용 차이, 결론이 달라지는 조건만 큰 글자로
  // 표시한다(UX-32). 추천 조합 기준이면 승인 기준(현재 선택 조합)의 금액과 실행 ID를 함께 표시한다.
  if (viewMode === 'presentation') {
    return (
      <div className={styles.screen} data-view-mode={viewMode}>
        {failure}
        {toolbar}
        <PresentationSummary
          brief={reportBrief({ summary, overview, ...subjectProp })}
          {...(shownRecommended === undefined
            ? {}
            : {
                basisNote: COPY.summaryPage.basis.presentation(
                  selectedTotal,
                  formatMagnitude(shownRecommended.basis.difference),
                ),
                approval: { total: selectedTotal, runId: selected.summary.record.runId },
              })}
        />
      </div>
    )
  }

  return (
    <div className={styles.screen} data-view-mode={viewMode}>
      {failure}
      {summary.exampleOrganization ? (
        <ExampleNotice {...(props.editHref === undefined ? {} : { editHref: props.editHref })} />
      ) : null}
      {toolbar}
      <h2 className={styles.srOnly}>{COPY.summaryPage.sections.answer}</h2>
      <div className={styles.lead}>
        <section
          aria-label={COPY.summaryPage.answerLabel}
          className={styles.conclusion}
          data-testid="decision-conclusion"
        >
          {statement === undefined ? null : (
            <DecisionCard statement={statement} context={context} />
          )}
          {recommendation === undefined ? null : (
            <p className={styles.reconcile}>{recommendation}</p>
          )}
        </section>
        <div className={styles.conditions} data-testid="decision-conditions">
          {statement === undefined ? null : (
            <ComparabilityChecklist
              comparability={summary.comparability}
              statement={statement}
              workloadsWithoutQualityCondition={summary.workloadsWithoutQualityCondition}
              workloads={overview.workloads}
              options={overview.options}
              record={summary.record}
              groupPassed
              {...subjectProp}
            />
          )}
          <TippingPointCard
            {...(summary.tippingPoint === undefined ? {} : { tippingPoint: summary.tippingPoint })}
            {...(summary.hardwareTippingPoints === undefined
              ? {}
              : { hardware: summary.hardwareTippingPoints })}
            optionName={context.optionName}
            periodLabel={periodLabel}
          />
        </div>
      </div>
      <KpiStrip
        summary={summary}
        rangeLabel={span}
        baselineName={context.baselineName}
        onShowEvidence={setEvidenceTarget}
        onEditBudget={canEditBudget ? () => setEditingBudget(true) : undefined}
        {...subjectProp}
      />
      {editingBudget ? (
        <BudgetEditor
          {...(scenario.budget === undefined ? {} : { budget: scenario.budget })}
          periods={overview.periods}
          currency={overview.currency}
          onApply={applyBudget}
          onCancel={() => setEditingBudget(false)}
        />
      ) : null}
      <h2 className={styles.srOnly}>{COPY.summaryPage.sections.alternatives}</h2>
      <DashboardRow columns={[7, 5]} joined>
        <RecommendedMixPanel
          recommendedMix={selected.summary.recommendedMix}
          rangeLabel={range}
          onApply={applySelection}
          workloadName={context.workloadName}
          optionName={context.optionName}
        />
        <SavingsOpportunityList
          recommendedMix={selected.summary.recommendedMix}
          opportunities={selected.summary.savingsOpportunities}
          onApply={applySelection}
          workloadName={context.workloadName}
          optionName={context.optionName}
        />
      </DashboardRow>
      <h2 className={styles.srOnly}>{COPY.summaryPage.sections.evidence}</h2>
      <div className={styles.ledger}>
        <DashboardRow columns={[7, 5]}>
          <Panel>
            <PeriodCostChart
              view={mix}
              periods={overview.periods}
              optionName={context.optionName}
              budgets={budgets}
              onShowEvidence={(periodId) => setEvidenceTarget({ periodId })}
              {...subjectProp}
            />
          </Panel>
          <Panel>
            <SensitivityChart
              assumptions={summary.assumptions}
              base={summary.budget.cumulative}
              {...subjectProp}
            />
          </Panel>
        </DashboardRow>
        <PeriodTable
          summary={summary}
          periodLabel={periodLabel}
          onShowEvidence={() => setEvidenceTarget('selected')}
          {...subjectProp}
        />
        <AssumptionList assumptions={summary.assumptions} {...subjectProp} />
      </div>
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          {...summaryEvidence(summary, mix, evidenceTarget, {
            period: periodLabel,
            option: context.optionName,
            range,
            span,
            ...subjectProp,
          })}
          record={mix.record}
          names={evidenceSubjectNames(overview)}
          onClose={closeEvidence}
        />
      )}
    </div>
  )
}

/**
 * 요약 화면의 계산 기준 안내다. 추천 조합 기준 결과가 있을 때만 내용을 표시하고, 기준 전환은 도구 줄의 표시 기준 분할
 * 버튼이 맡는다. 화면 낭독기가 기준 전환을 읽도록 내용이 없어도 영역을 유지한다.
 */
function BasisNotice({
  selected,
  recommended,
  showSelected,
}: {
  readonly selected: DecisionSummaryDto
  readonly recommended: Loaded['recommended']
  readonly showSelected: boolean
}) {
  return (
    <p role="status" className={`${styles.notice} ${styles.basis}`} data-testid="summary-basis">
      {basisNoticeText(selected, recommended, showSelected)}
    </p>
  )
}

/** 계산 기준 안내 문구다. 추천 조합 기준 결과가 없으면 문구를 만들지 않는다. */
function basisNoticeText(
  selected: DecisionSummaryDto,
  recommended: Loaded['recommended'],
  showSelected: boolean,
): string | null {
  if (recommended === undefined) return null
  const copy = COPY.summaryPage.basis
  const difference = formatMagnitude(recommended.basis.difference)
  return showSelected
    ? copy.selected(cumulativeText(recommended.summary), difference)
    : copy.recommended(cumulativeText(selected), difference)
}

/**
 * 요약 화면의 표시 기준 분할 버튼이다. 시나리오를 바꾸지 않는 보기 전환이므로 검토·발표 보기 전환과 같은 형식을
 * 사용하고, 시나리오를 바꾸는 '추천 조합으로 바꾸기'와 구분한다.
 */
function BasisToggle({
  showSelected,
  onChange,
}: {
  readonly showSelected: boolean
  readonly onChange: (showSelected: boolean) => void
}) {
  const copy = COPY.summaryPage.basis
  const options = [
    { selected: false, label: copy.recommendedOption },
    { selected: true, label: copy.selectedOption },
  ] as const
  return (
    <div role="group" aria-label={copy.toggleLabel} className={toggleStyles.group}>
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          className={toggleStyles.button}
          aria-pressed={showSelected === option.selected}
          onClick={() => onChange(option.selected)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** 기간별 금액, 누적 금액, 단위 비용, 기간별 예산 대비 차이의 표다. */
function PeriodTable({
  summary,
  periodLabel,
  onShowEvidence,
  subject,
}: {
  readonly summary: DecisionSummaryDto
  readonly periodLabel: (periodId: string) => string
  readonly onShowEvidence: () => void
  readonly subject?: string
}) {
  const headingId = useId()
  const copy = COPY.summaryPage
  const hasBudget = summary.budget.periods.some((period) => period.budgetVariance !== undefined)
  return (
    <Panel labelledBy={headingId}>
      <div className={styles.tableHead}>
        <h3 id={headingId} className={summaryCard.label}>
          {copy.periodsTable}
        </h3>
        <EvidenceButton
          label={COPY.totalsEvidence.periodsButton(subject)}
          onClick={onShowEvidence}
        />
      </div>
      <ScrollRegion label={COPY.scrollRegion.table(copy.periodsTable)} className={styles.scroll}>
        <table className={styles.periods}>
          <caption className={styles.srOnly}>{copy.periodsTable}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.periodColumn}</th>
              <th scope="col">{copy.periodCostColumn}</th>
              <th scope="col">{copy.cumulativeColumn}</th>
              <th scope="col">{copy.perUserColumn}</th>
              <th scope="col">{copy.perRequestColumn}</th>
              {hasBudget ? <th scope="col">{copy.budgetColumn}</th> : null}
              {hasBudget ? <th scope="col">{copy.budgetVarianceColumn}</th> : null}
            </tr>
          </thead>
          <tbody>
            {summary.budget.periods.map((period) => (
              <tr key={period.periodId}>
                <th scope="row">{periodLabel(period.periodId)}</th>
                <td data-label={copy.periodCostColumn}>
                  <CostValueCell cost={period.total} compact />
                </td>
                <td data-label={copy.cumulativeColumn}>
                  <CostValueCell cost={period.cumulative} compact />
                </td>
                <td data-label={copy.perUserColumn}>
                  <CostValueCell cost={period.costPerUserPerMonth.cost} compact />
                </td>
                <td data-label={copy.perRequestColumn}>
                  <CostValueCell cost={period.costPerRequest.cost} compact />
                </td>
                {hasBudget ? (
                  <td data-label={copy.budgetColumn}>
                    {period.budgetVariance === undefined ? null : (
                      <MoneyAmount money={period.budgetVariance.budget} />
                    )}
                  </td>
                ) : null}
                {hasBudget ? (
                  <td data-label={copy.budgetVarianceColumn}>
                    {period.budgetVariance === undefined ? null : (
                      <CostValueCell cost={period.budgetVariance.variance} compact signed />
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Panel>
  )
}
