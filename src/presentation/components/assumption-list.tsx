import { useId } from 'react'
import type { CostValueDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { assumptionDecisionOf } from '@/presentation/view-models/assumption-decision'
import { costStatusLabel, formatMoney } from '@/presentation/view-models/format'
import styles from './assumption-list.module.css'
import { ScrollRegion } from './scroll-region'
import summaryCard from './summary-card.module.css'

/**
 * 확인이 필요한 가정의 표다. 가정마다 설명, 낮음 값과 높음 값의 누적 금액, 변화 폭, 배포 방식 결론의 변경 여부를
 * 한 행에 표시한다. 워크북 셀 주소(원본 위치)는 워크북이 없는 사용자에게 의미가 없으므로 보고서의 가정 표에만
 * 표시한다(UX-19). 행 순서는 유스케이스가 정한 변화 폭 순서를 따른다.
 */
export function AssumptionList({
  assumptions,
  subject,
}: {
  readonly assumptions: readonly AssumptionDto[]
  /** 변화 폭 설명의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. */
  readonly subject?: string
}) {
  const headingId = useId()
  const copy = COPY.assumptions
  return (
    <section aria-labelledby={headingId} className={summaryCard.card}>
      <h3 id={headingId} className={summaryCard.label}>
        {copy.label}
      </h3>
      {assumptions.length === 0 ? (
        <p>{copy.empty}</p>
      ) : (
        <>
          <p className={summaryCard.formula}>{copy.formula(subject)}</p>
          <ScrollRegion label={COPY.scrollRegion.table(copy.label)} className={styles.scroll}>
            <table className={styles.table}>
              <caption className={styles.srOnly}>{copy.label}</caption>
              <thead>
                <tr>
                  <th scope="col">{copy.assumptionColumn}</th>
                  <th scope="col">{copy.noteColumn}</th>
                  <th scope="col" className={styles.number}>
                    {copy.lowColumn}
                  </th>
                  <th scope="col" className={styles.number}>
                    {copy.highColumn}
                  </th>
                  <th scope="col" className={styles.number}>
                    {copy.swingColumn}
                  </th>
                  <th scope="col">{copy.decisionColumn}</th>
                </tr>
              </thead>
              <tbody>
                {assumptions.map((assumption) => (
                  <tr key={assumption.assumptionId}>
                    <th scope="row">{assumption.label}</th>
                    <td className={styles.note} data-label={copy.noteColumn}>
                      {assumption.note}
                    </td>
                    <td className={styles.number} data-label={copy.lowColumn}>
                      {costText(assumption.low.total)}
                    </td>
                    <td className={styles.number} data-label={copy.highColumn}>
                      {costText(assumption.high.total)}
                    </td>
                    <td className={styles.number} data-label={copy.swingColumn}>
                      {costText(assumption.swing)}
                    </td>
                    <td
                      data-changes={assumption.changesDecision}
                      className={styles.decision}
                      data-label={copy.decisionColumn}
                    >
                      {copy.decisions[assumptionDecisionOf(assumption)]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </>
      )}
    </section>
  )
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoney(cost.value) : costStatusLabel(cost.status)
}
