'use client'

import { useCallback, useEffect, useId, useState } from 'react'
import type {
  DecisionQuestionTypeDto,
  DecisionSummaryDto,
} from '@/application/dtos/decision-summary'
import type { MixViewDto } from '@/application/dtos/mix-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import type { ApplicationErrorDto, Result } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'
import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import { changeRateText, periodRangeLabel } from '@/presentation/view-models/format'
import { statementContextOf } from '@/presentation/view-models/statement-text'
import { totalsEvidence, type TotalsTarget } from '@/presentation/view-models/totals-evidence'
import { AssumptionList } from './assumption-list'
import { ComparabilityChecklist } from './comparability-checklist'
import { CostValueCell } from './cost-value-cell'
import { DecisionCard } from './decision-card'
import styles from './decision-summary-screen.module.css'
import { downloadFile } from './download-file'
import { EvidenceDrawer } from './evidence-drawer'
import { QuestionTabs } from './question-tabs'
import { RecordLine } from './record-line'
import summaryCard from './summary-card.module.css'
import { TippingPointCard } from './tipping-point-card'
import { ViewModeToggle } from './view-mode-toggle'

/** 의사결정 요약 화면이 사용하는 유스케이스다. */
export interface SummaryServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly composeDecisionSummary: (input: ScenarioInput) => Promise<Result<DecisionSummaryDto>>
  /** 합계 금액의 근거(대안별 기간 금액과 산식)를 가져온다. */
  readonly buildDeploymentMix: (input: ScenarioInput) => Promise<Result<MixViewDto>>
  readonly exportCsv: (input: ScenarioInput) => Promise<Result<ExportedFile>>
}

/** 공유 링크로 복원하는 화면 상태다. */
export interface SummaryViewState {
  readonly viewMode: ViewMode
  readonly questionType: DecisionQuestionTypeDto
}

interface DecisionSummaryScreenProps {
  readonly scenario: ScenarioInput
  readonly services: SummaryServices
  readonly initialViewMode?: ViewMode
  readonly initialQuestion?: DecisionQuestionTypeDto
  /** 보기나 질문을 바꿀 때마다 호출한다. 주소를 갱신하는 데 사용한다. */
  readonly onStateChange?: (state: SummaryViewState) => void
  /** 시나리오와 화면 상태를 복원하는 공유 링크를 만든다. 만들 수 없으면 예외를 던진다. */
  readonly buildShareUrl: (scenario: ScenarioInput, state: SummaryViewState) => string
  readonly download?: (file: ExportedFile) => void
  /** 가정을 바꾸는 화면(업무별 조합)의 주소다. */
  readonly editHref?: string
}

interface Loaded {
  readonly overview: ScenarioOverviewDto
  readonly summary: DecisionSummaryDto
  readonly mix: MixViewDto
}

/**
 * 의사결정 요약 화면(시안 A)이다. 결정 질문마다 결론이나 비교 결과를 보여주고, 검토 보기에서는
 * 결론 표시 조건 점검, 확인할 가정, 기간별 금액까지 보여준다. 두 보기는 같은 계산 결과를 사용한다.
 */
export function DecisionSummaryScreen(props: DecisionSummaryScreenProps) {
  const { scenario, services, onStateChange } = props
  const idPrefix = useId()
  const [loaded, setLoaded] = useState<Loaded>()
  const [error, setError] = useState<ApplicationErrorDto>()
  const [viewMode, setViewMode] = useState<ViewMode>(props.initialViewMode ?? 'review')
  const [question, setQuestion] = useState<DecisionQuestionTypeDto>(
    props.initialQuestion ?? 'deployment_mix',
  )
  const [shareUrl, setShareUrl] = useState<string>()
  const [message, setMessage] = useState('')
  const [evidenceTarget, setEvidenceTarget] = useState<TotalsTarget>()
  const closeEvidence = useCallback(() => setEvidenceTarget(undefined), [])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      services.calculateScenario(scenario),
      services.composeDecisionSummary(scenario),
      services.buildDeploymentMix(scenario),
    ]).then(([overview, summary, mix]) => {
      if (cancelled) {
        return
      }
      if (overview.ok && summary.ok && mix.ok) {
        setLoaded({ overview: overview.value, summary: summary.value, mix: mix.value })
        return
      }
      const failed = [overview, summary, mix].find((result) => !result.ok)
      setError(failed?.ok === false ? failed.error : undefined)
    })
    return () => {
      cancelled = true
    }
  }, [scenario, services])

  useEffect(() => {
    onStateChange?.({ viewMode, questionType: question })
  }, [viewMode, question, onStateChange])

  if (loaded === undefined) {
    return error === undefined ? (
      <p role="status">{COPY.summaryPage.loading}</p>
    ) : (
      <p role="alert">{COPY.summaryPage.failed(error.code, error.message)}</p>
    )
  }

  const { overview, summary, mix } = loaded
  const review = viewMode === 'review'
  const showEvidence = review ? setEvidenceTarget : undefined
  const statement = summary.statements.find((item) => item.questionType === question)
  const context = statementContextOf(summary, overview)
  const tabId = (item: DecisionQuestionTypeDto) => `${idPrefix}-tab-${item}`
  const panelId = `${idPrefix}-panel`

  const share = async () => {
    let url: string
    try {
      url = props.buildShareUrl(scenario, { viewMode, questionType: question })
    } catch {
      setShareUrl(undefined)
      setMessage(COPY.summaryPage.shareFailed)
      return
    }
    setShareUrl(url)
    try {
      await navigator.clipboard.writeText(url)
      setMessage(COPY.summaryPage.copied)
    } catch {
      setMessage(COPY.summaryPage.copyManually)
    }
  }

  const exportCsv = async () => {
    const result = await services.exportCsv(scenario)
    if (result.ok) {
      ;(props.download ?? downloadFile)(result.value)
    } else {
      setMessage(COPY.summaryPage.exportFailed(result.error.code))
    }
  }

  return (
    <div className={styles.screen} data-view-mode={viewMode}>
      <div className={styles.toolbar}>
        <ViewModeToggle value={viewMode} onChange={setViewMode} />
        <div className={styles.actions}>
          {props.editHref === undefined ? null : (
            <a className={styles.link} href={props.editHref}>
              {COPY.summaryPage.editAssumptions}
            </a>
          )}
          <button type="button" className={styles.button} onClick={() => void share()}>
            {COPY.summaryPage.shareButton}
          </button>
          <button type="button" className={styles.button} onClick={() => void exportCsv()}>
            {COPY.summaryPage.exportButton}
          </button>
        </div>
      </div>
      <RecordLine record={summary.record} />
      {shareUrl === undefined ? null : (
        <label className={styles.share}>
          <span>{COPY.summaryPage.shareLabel}</span>
          <input
            readOnly
            value={shareUrl}
            className={styles.shareInput}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
      <p role="status" aria-label={COPY.summaryPage.shareStatus} className={styles.message}>
        {message}
      </p>
      <QuestionTabs value={question} onChange={setQuestion} tabId={tabId} panelId={panelId} />
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(question)} className={styles.answer}>
        {statement === undefined ? null : (
          <>
            <DecisionCard statement={statement} context={context} />
            {review ? (
              <ComparabilityChecklist
                comparability={summary.comparability}
                statement={statement}
                workloadsWithoutQualityCondition={summary.workloadsWithoutQualityCondition}
                workloads={overview.workloads}
                options={overview.options}
              />
            ) : null}
          </>
        )}
      </div>
      <div className={styles.cards}>
        <TippingPointCard
          {...(summary.tippingPoint === undefined ? {} : { tippingPoint: summary.tippingPoint })}
          optionName={context.optionName}
          periodLabel={(periodId) =>
            overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId
          }
        />
        <BaselineCard summary={summary} onShowEvidence={showEvidence} />
        {review ? <AssumptionList assumptions={summary.assumptions} /> : null}
      </div>
      {review ? (
        <PeriodTable
          summary={summary}
          overview={overview}
          onShowEvidence={() => setEvidenceTarget('selected')}
        />
      ) : null}
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          {...totalsEvidence(mix, evidenceTarget, {
            period: (periodId) =>
              overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
            option: (optionId) =>
              overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
            range: periodRangeLabel(overview.periods),
          })}
          record={mix.record}
          onClose={closeEvidence}
        />
      )}
    </div>
  )
}

function BaselineCard({
  summary,
  onShowEvidence,
}: {
  readonly summary: DecisionSummaryDto
  /** 검토 보기에서만 지정한다. 지정하면 금액 옆에 근거 보기 버튼을 둔다. */
  readonly onShowEvidence: ((target: TotalsTarget) => void) | undefined
}) {
  const headingId = useId()
  const { savings, budget } = summary
  const button = (target: TotalsTarget, label: string) =>
    onShowEvidence === undefined ? null : (
      <button
        type="button"
        className={styles.evidence}
        aria-label={label}
        onClick={() => onShowEvidence(target)}
      >
        {COPY.totalsEvidence.button}
      </button>
    )
  return (
    <section aria-labelledby={headingId} className={summaryCard.card}>
      <h3 id={headingId} className={summaryCard.label}>
        {COPY.summaryPage.baselineCard}
      </h3>
      <p className={summaryCard.value}>
        <CostValueCell cost={savings.difference} compact />
        {button('difference', COPY.totalsEvidence.differenceButton)}
      </p>
      <p>{changeRateText(savings.changeRate)}</p>
      <p>
        {COPY.summaryPage.selectedLabel} <CostValueCell cost={budget.cumulative} compact />
        {button('selected', COPY.totalsEvidence.selectedButton)} · {COPY.summaryPage.baselineLabel}{' '}
        <CostValueCell cost={savings.baselineCumulative} compact />
        {button('baseline', COPY.totalsEvidence.baselineButton)}
      </p>
    </section>
  )
}

function PeriodTable({
  summary,
  overview,
  onShowEvidence,
}: {
  readonly summary: DecisionSummaryDto
  readonly overview: ScenarioOverviewDto
  readonly onShowEvidence: () => void
}) {
  return (
    <div className={styles.periodsBlock}>
      <table className={styles.periods}>
        <caption className={styles.caption}>{COPY.summaryPage.periodsTable}</caption>
        <thead>
          <tr>
            <th scope="col">{COPY.summaryPage.periodColumn}</th>
            <th scope="col">{COPY.summaryPage.periodCostColumn}</th>
            <th scope="col">{COPY.summaryPage.cumulativeColumn}</th>
          </tr>
        </thead>
        <tbody>
          {summary.budget.periods.map((period) => (
            <tr key={period.periodId}>
              <th scope="row">
                {overview.periods.find((item) => item.periodId === period.periodId)?.label ??
                  period.periodId}
              </th>
              <td>
                <CostValueCell cost={period.total} compact />
              </td>
              <td>
                <CostValueCell cost={period.cumulative} compact />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className={styles.evidence}
        aria-label={COPY.totalsEvidence.periodsButton}
        onClick={onShowEvidence}
      >
        {COPY.totalsEvidence.button}
      </button>
    </div>
  )
}
