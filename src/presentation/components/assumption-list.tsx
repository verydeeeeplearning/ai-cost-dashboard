import { useId } from 'react'
import type { CostValueDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { costStatusLabel, formatMoney } from '@/presentation/view-models/format'
import styles from './summary-card.module.css'

/** 확인이 필요한 가정이다. 가정마다 낮음·높음 값의 누적 금액과 변화 폭, 결론 영향 여부를 표시한다. */
export function AssumptionList({
  assumptions,
}: {
  readonly assumptions: readonly AssumptionDto[]
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h3 id={headingId} className={styles.label}>
        {COPY.assumptions.label}
      </h3>
      {assumptions.length === 0 ? (
        <p>{COPY.assumptions.empty}</p>
      ) : (
        <>
          <p className={styles.formula}>{COPY.assumptions.formula}</p>
          <ul className={styles.list} aria-label={COPY.assumptions.label}>
            {assumptions.map((assumption) => (
              <li key={assumption.assumptionId}>
                <strong>{assumption.label}</strong>
                <span>{assumption.note}</span>
                {assumption.sourceRef === undefined ? null : (
                  <span className={styles.source}>
                    {COPY.assumptions.source(assumption.sourceRef)}
                  </span>
                )}
                <span>{COPY.assumptions.swing(costText(assumption.swing))}</span>
                <span>
                  {COPY.assumptions.range(
                    costText(assumption.low.total),
                    costText(assumption.high.total),
                  )}
                </span>
                {assumption.changesDecision ? (
                  <span className={styles.flag}>{COPY.assumptions.changesDecision}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoney(cost.value) : costStatusLabel(cost.status)
}
