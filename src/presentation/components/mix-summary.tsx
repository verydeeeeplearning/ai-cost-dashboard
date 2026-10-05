import type { PeriodDto } from '@/application/dtos/common'
import type { ComparabilityIssueDto, MixViewDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import { COMPONENT_LABELS, COPY } from '@/presentation/copy'
import { baselineName } from '@/presentation/view-models/baseline-name'
import { changeRateText, formatDelta, periodRangeLabel } from '@/presentation/view-models/format'
import type { TotalsTarget } from '@/presentation/view-models/totals-evidence'
import { CostValueCell } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './mix-summary.module.css'

interface MixSummaryProps {
  readonly view: MixViewDto
  readonly options: readonly OptionOverviewDto[]
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly periods: readonly PeriodDto[]
  /** 지정하면 합계 옆에 근거 보기 버튼을 둔다. */
  readonly onShowEvidence?: (target: TotalsTarget) => void
}

/** 선택 조합의 합계, 기준안 대비 차이, 기간별 금액, 배포 방식별 구성, 비교 조건 점검 결과를 표시한다. */
export function MixSummary({ view, options, workloads, periods, onShowEvidence }: MixSummaryProps) {
  const nameOf = (optionId: string) =>
    options.find((option) => option.optionId === optionId)?.name ?? optionId
  const workloadName = (workloadId: string) =>
    workloads.find((workload) => workload.workloadId === workloadId)?.name ?? workloadId
  const { difference } = view
  const baseline = baselineName(view.baselineIdentity, nameOf)
  return (
    <section className={styles.summary} aria-labelledby="mix-summary-heading">
      <h2 id="mix-summary-heading" className={styles.heading}>
        {COPY.summary.heading}
      </h2>
      <div className={styles.totals}>
        <div>
          <span className={styles.label}>
            {COPY.summary.selectedTotal(periodRangeLabel(periods))}
          </span>
          <span className={styles.total} data-testid="selected-total">
            <CostValueCell cost={view.selected.cumulative} />
          </span>
          <TotalsEvidenceButton target="selected" onShowEvidence={onShowEvidence} />
        </div>
        <div>
          <span className={styles.label}>{COPY.summary.baselineDelta(baseline)}</span>
          <span className={styles.delta} data-testid="baseline-delta">
            {difference.status === 'calculated' ? (
              <>
                <span className={styles.amount}>{formatDelta(difference.value)}</span>
                <span className={styles.rate}>{changeRateText(view.changeRate)}</span>
              </>
            ) : (
              <CostValueCell cost={difference} />
            )}
          </span>
          <TotalsEvidenceButton target="difference" onShowEvidence={onShowEvidence} />
        </div>
        <div>
          <span className={styles.label}>{COPY.summary.baselineTotal(baseline)}</span>
          <span data-testid="baseline-total">
            <CostValueCell cost={view.baseline.cumulative} />
          </span>
          <TotalsEvidenceButton target="baseline" onShowEvidence={onShowEvidence} />
        </div>
      </div>
      <table className={styles.periods}>
        <caption className={styles.caption}>{COPY.summary.periodTable}</caption>
        <thead>
          <tr>
            <th scope="col">{COPY.summary.periodColumn}</th>
            <th scope="col">{COPY.summary.selectedColumn}</th>
            <th scope="col">{COPY.summary.baselineColumn}</th>
          </tr>
        </thead>
        <tbody>
          {view.selected.periods.map((period, index) => {
            const baseline = view.baseline.periods[index]
            return (
              <tr key={period.periodId}>
                <th scope="row">
                  {periods.find((item) => item.periodId === period.periodId)?.label ??
                    period.periodId}
                </th>
                <td>
                  <CostValueCell cost={period.total} compact />
                </td>
                <td>
                  {baseline === undefined ? null : <CostValueCell cost={baseline.total} compact />}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <ul className={styles.composition} aria-label={COPY.summary.composition}>
        {view.selected.options.map((option) => (
          <li key={option.optionId}>
            <span className={styles.optionName}>{nameOf(option.optionId)}</span>
            <span className={styles.optionWorkloads}>
              {option.workloadIds.map(workloadName).join(', ')}
            </span>
            <CostValueCell cost={option.cumulative} compact />
          </li>
        ))}
      </ul>
      <div
        role="status"
        aria-label={COPY.summary.comparability}
        className={styles.check}
        data-comparable={view.comparability.comparable}
      >
        {view.comparability.comparable ? (
          <p>{COPY.summary.comparable}</p>
        ) : (
          <>
            <p>{COPY.summary.notComparable}</p>
            <ul>
              {view.comparability.issues.map((issue, index) => (
                <li key={`${issue.code}-${issue.optionId ?? index}`}>{issueText(issue, nameOf)}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

const EVIDENCE_BUTTON_LABELS: Readonly<Record<TotalsTarget, string>> = {
  selected: COPY.totalsEvidence.selectedButton(),
  baseline: COPY.totalsEvidence.baselineButton,
  difference: COPY.totalsEvidence.differenceButton,
}

function TotalsEvidenceButton({
  target,
  onShowEvidence,
}: {
  readonly target: TotalsTarget
  readonly onShowEvidence: ((target: TotalsTarget) => void) | undefined
}) {
  return onShowEvidence === undefined ? null : (
    <EvidenceButton
      label={EVIDENCE_BUTTON_LABELS[target]}
      onClick={() => onShowEvidence(target)}
      className={styles.evidenceSlot}
    />
  )
}

function issueText(issue: ComparabilityIssueDto, nameOf: (optionId: string) => string): string {
  if (issue.code === 'COST_BOUNDARY') {
    const components = (issue.missingComponents ?? [])
      .map((component) => COMPONENT_LABELS[component] ?? component)
      .join('·')
    return COPY.summary.missingComponents(nameOf(issue.optionId ?? ''), components)
  }
  return issue.code === 'PRICING_CONDITION'
    ? COPY.summary.pricingCondition
    : COPY.summary.demandBasis
}
