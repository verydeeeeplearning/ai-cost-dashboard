import { useId } from 'react'
import type { ResultDecisionEvidenceDto } from '@/application/dtos/result-document'
import { adoptedImprovementLines } from '@/presentation/view-models/adopted-improvements'
import { formatPercent } from '@/presentation/view-models/format'
import { storedCostOf, storedCostText } from '@/presentation/view-models/stored-report-view'
import { CostValueCell } from './cost-value-cell'
import { ScrollRegion } from './scroll-region'
import styles from './report-view.module.css'

/** 편집 보고와 저장 보고가 같은 처리 분기·비용·가격 근거를 표시한다. */
export function DecisionPolicyEvidence({
  evidence,
  workloadName,
  optionName,
  periodLabel,
}: {
  readonly evidence: ResultDecisionEvidenceDto | undefined
  readonly workloadName: (id: string) => string
  readonly optionName: (id: string) => string
  readonly periodLabel: (id: string) => string
}) {
  const headingId = useId()
  if (evidence?.adoptedImprovements == null) return null
  const rules = adoptedImprovementLines(evidence.adoptedImprovements, workloadName, optionName)
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId}>채택한 개선 규칙</h3>
      <ul>
        {rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <p>원본 수요에 최종 규칙을 한 번 적용한 선택안이다. 기준안은 원래 조건을 유지한다.</p>
      <ScrollRegion label="채택안의 처리 분기 표">
        <table className={styles.table} aria-label="채택안의 처리 분기">
          <thead>
            <tr>
              <th scope="col">기간</th>
              <th scope="col">업무</th>
              <th scope="col">처리 경로</th>
              <th scope="col">요청 비중</th>
              <th scope="col">기간 비용</th>
              <th scope="col">가격 근거</th>
            </tr>
          </thead>
          <tbody>
            {evidence.processingBranches
              .filter((branch) => branch.selection === 'selected')
              .map((branch) => {
                const prices = evidence.priceApplications
                  .filter(
                    (item) =>
                      item.selection === 'selected' &&
                      item.periodId === branch.periodId &&
                      item.workloadId === branch.workloadId &&
                      item.optionId === branch.optionId,
                  )
                  .flatMap((item) => [
                    ...item.resolvedPrices.map((price) => price.id),
                    ...(item.staticPriceReferences == null
                      ? []
                      : [
                          item.staticPriceReferences.inputPriceRevisionId,
                          item.staticPriceReferences.outputPriceRevisionId,
                        ]),
                  ])
                return (
                  <tr key={`${branch.periodId}:${branch.workloadId}:${branch.optionId}`}>
                    <td>{periodLabel(branch.periodId)}</td>
                    <th scope="row">
                      {workloadName(branch.originalWorkloadId ?? branch.workloadId)}
                    </th>
                    <td>{optionName(branch.optionId)}</td>
                    <td>
                      {branch.requestShare == null
                        ? branch.monthlyRequests === '0'
                          ? '요청 없음'
                          : '당시 비중 근거 미보존'
                        : formatPercent(branch.requestShare)}
                    </td>
                    <td>
                      {branch.cost === undefined ? (
                        '당시 비용 근거 미보존'
                      ) : branch.cost.status === 'calculated' ? (
                        storedCostText(branch.cost)
                      ) : (
                        <CostValueCell cost={storedCostOf(branch.cost)} />
                      )}
                    </td>
                    <td>{prices.length === 0 ? '개별 가격 개정 미보존' : prices.join(', ')}</td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  )
}
