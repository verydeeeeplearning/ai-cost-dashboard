import type { DecisionStatementDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { statementText, type StatementContext } from '@/presentation/view-models/statement-text'
import styles from './decision-card.module.css'

interface DecisionCardProps {
  readonly statement: DecisionStatementDto
  readonly context: StatementContext
}

/**
 * 결정 질문 하나의 결론이다. 결론 표시 조건을 충족하면 결론 문장과 업무별 선택을, 충족하지 않으면
 * 비교 결과와 사유를 표시한다. 조건부 결론은 결론이 유지되는 조건을 함께 표시한다.
 */
export function DecisionCard({ statement, context }: DecisionCardProps) {
  const text = statementText(statement, context)
  const reasonsLabel =
    statement.status === 'comparison_only'
      ? COPY.summaryPage.reasonsList
      : COPY.summaryPage.conditionalReasonsList
  return (
    <article className={styles.card}>
      <span className={styles.status} data-status={statement.status}>
        {text.status}
      </span>
      <h3 className={styles.headline}>{text.headline}</h3>
      {text.selection.length === 0 ? null : (
        <ul className={styles.selection} aria-label={COPY.summaryPage.selectionList}>
          {text.selection.map((item) => (
            <li key={item}>
              <SelectionItem text={item} />
            </li>
          ))}
        </ul>
      )}
      {text.conditions.length === 0 ? null : (
        <ul className={styles.conditions} aria-label={COPY.summaryPage.conditionsList}>
          {text.conditions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {text.reasons.length === 0 ? null : (
        <ul className={styles.reasons} aria-label={reasonsLabel}>
          {text.reasons.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </article>
  )
}

/** 업무별 선택 '업무: 배포 방식'을 업무 이름과 배포 방식으로 나눠 표시한다. 읽는 문장은 원문과 같다. */
function SelectionItem({ text }: { readonly text: string }) {
  const index = text.indexOf(': ')
  if (index < 0) return <>{text}</>
  return (
    <>
      <span className={styles.workload}>{text.slice(0, index + 1)}</span>{' '}
      <strong className={styles.option}>{text.slice(index + 2)}</strong>
    </>
  )
}
