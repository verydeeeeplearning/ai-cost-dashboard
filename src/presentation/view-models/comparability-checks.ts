import type { CalculationRecordDto } from '@/application/dtos/common'
import type { DecisionStatementDto } from '@/application/dtos/decision-summary'
import type { ComparabilityDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import { COMPONENT_LABELS, COPY } from '@/presentation/copy'

export interface ComparabilityCheckInput {
  readonly comparability: ComparabilityDto
  readonly statement: DecisionStatementDto
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
  readonly record: Pick<CalculationRecordDto, 'priceAsOf' | 'verification'>
}

/** ok는 통과, warn은 결론을 표시하지만, 확인이 필요한 항목, fail은 결론을 표시하지 못하는 항목이다. */
export type CheckState = 'ok' | 'warn' | 'fail'

export interface CheckItem {
  readonly state: CheckState
  readonly text: string
  readonly details: readonly string[]
}

/**
 * 선택 조합의 비교 조건 점검 항목이다. 요약 화면과 보고서가 같은 항목 구성을 사용한다. 첫 항목은 가격 검증 상태이고,
 * 다음으로 수요 기준, GPU 단가 조건, 비용 포함 범위, 품질 조건, 비용 산정 여부를 점검한다.
 */
export function comparabilityChecks(input: ComparabilityCheckInput): readonly CheckItem[] {
  const { comparability, statement, record } = input
  const { checklist } = COPY
  const workloadName = (id: string) =>
    input.workloads.find((item) => item.workloadId === id)?.name ?? id
  const optionName = (id: string) => input.options.find((item) => item.optionId === id)?.name ?? id
  const issuesOf = (code: string) => comparability.issues.filter((issue) => issue.code === code)
  const boundaryIssues = issuesOf('COST_BOUNDARY')
  const incomplete = statement.reasons.filter((reason) => reason.code === 'INCOMPLETE_COST')
  const verified = record.verification === 'verified'
  const items: CheckItem[] = [
    {
      state: verified ? 'ok' : 'warn',
      text: checklist.price(record.priceAsOf, COPY.record[record.verification]),
      details: verified ? [] : [checklist.priceIssue],
    },
    passFail(issuesOf('DEMAND_BASIS').length === 0, checklist.demand, checklist.demandIssue, []),
    passFail(
      issuesOf('PRICING_CONDITION').length === 0,
      checklist.pricing,
      checklist.pricingIssue,
      [],
    ),
    passFail(
      boundaryIssues.length === 0,
      checklist.boundary,
      checklist.boundaryIssue,
      boundaryIssues.map((issue) =>
        COPY.summary.missingComponents(
          optionName(issue.optionId ?? ''),
          (issue.missingComponents ?? [])
            .map((component) => COMPONENT_LABELS[component] ?? component)
            .join('·'),
        ),
      ),
    ),
    passFail(
      input.workloadsWithoutQualityCondition.length === 0,
      checklist.quality,
      checklist.qualityIssue,
      input.workloadsWithoutQualityCondition.length === 0
        ? []
        : [
            COPY.statement.reasons.QUALITY_CONDITION_MISSING(
              input.workloadsWithoutQualityCondition.map(workloadName).join(', '),
            ),
          ],
    ),
    passFail(
      incomplete.length === 0,
      checklist.cost,
      checklist.costIssue,
      incomplete.map((reason) =>
        COPY.statement.reasons.INCOMPLETE_COST(reason.subjects.map(workloadName).join(', ')),
      ),
    ),
  ]
  return items
}

function passFail(
  ok: boolean,
  label: string,
  issue: string,
  details: readonly string[],
): CheckItem {
  return { state: ok ? 'ok' : 'fail', text: ok ? label : issue, details }
}
