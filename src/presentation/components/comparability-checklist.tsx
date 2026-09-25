import type { DecisionStatementDto } from '@/application/dtos/decision-summary'
import type { ComparabilityDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import { COMPONENT_LABELS, COPY } from '@/presentation/copy'
import styles from './comparability-checklist.module.css'

interface ComparabilityChecklistProps {
  readonly comparability: ComparabilityDto
  readonly statement: DecisionStatementDto
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
}

interface CheckItem {
  readonly ok: boolean
  readonly label: string
  readonly issue: string
  readonly details: readonly string[]
}

/** 결론 표시 조건을 항목별로 점검한 결과다. 통과 여부는 기호와 함께 '일치', '불일치' 문구로도 표시한다. */
export function ComparabilityChecklist(props: ComparabilityChecklistProps) {
  const { comparability, statement } = props
  const { checklist } = COPY
  const workloadName = (id: string) =>
    props.workloads.find((item) => item.workloadId === id)?.name ?? id
  const optionName = (id: string) => props.options.find((item) => item.optionId === id)?.name ?? id
  const issuesOf = (code: string) => comparability.issues.filter((issue) => issue.code === code)
  const boundaryIssues = issuesOf('COST_BOUNDARY')
  const incomplete = statement.reasons.filter((reason) => reason.code === 'INCOMPLETE_COST')
  const items: CheckItem[] = [
    {
      ok: issuesOf('DEMAND_BASIS').length === 0,
      label: checklist.demand,
      issue: checklist.demandIssue,
      details: [],
    },
    {
      ok: issuesOf('PRICING_CONDITION').length === 0,
      label: checklist.pricing,
      issue: checklist.pricingIssue,
      details: [],
    },
    {
      ok: boundaryIssues.length === 0,
      label: checklist.boundary,
      issue: checklist.boundaryIssue,
      details: boundaryIssues.map((issue) =>
        COPY.summary.missingComponents(
          optionName(issue.optionId ?? ''),
          (issue.missingComponents ?? [])
            .map((component) => COMPONENT_LABELS[component] ?? component)
            .join('·'),
        ),
      ),
    },
    {
      ok: props.workloadsWithoutQualityCondition.length === 0,
      label: checklist.quality,
      issue: checklist.qualityIssue,
      details:
        props.workloadsWithoutQualityCondition.length === 0
          ? []
          : [
              COPY.statement.reasons.QUALITY_CONDITION_MISSING(
                props.workloadsWithoutQualityCondition.map(workloadName).join(', '),
              ),
            ],
    },
    {
      ok: incomplete.length === 0,
      label: checklist.cost,
      issue: checklist.costIssue,
      details: incomplete.map((reason) =>
        COPY.statement.reasons.INCOMPLETE_COST(reason.subjects.map(workloadName).join(', ')),
      ),
    },
  ]
  return (
    <ul className={styles.list} aria-label={checklist.label}>
      {items.map((item) => (
        <li key={item.label} data-ok={item.ok} className={styles.item}>
          <span className={styles.srOnly}>{item.ok ? checklist.ok : checklist.notOk}</span>
          <span className={styles.text}>
            {item.ok ? item.label : item.issue}
            {item.details.map((detail) => (
              <span key={detail} className={styles.detail}>
                {detail}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  )
}
