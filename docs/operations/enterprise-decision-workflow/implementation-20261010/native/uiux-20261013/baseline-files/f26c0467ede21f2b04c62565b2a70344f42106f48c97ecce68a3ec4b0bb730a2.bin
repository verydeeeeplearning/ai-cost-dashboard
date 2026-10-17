import Link from 'next/link'
import { COPY } from '@/presentation/copy'
import styles from './example-notice.module.css'
import { TermTooltip, type GlossaryTerm } from './term-tooltip'

const TERMS: readonly GlossaryTerm[] = [
  'closed_api',
  'open_api',
  'neocloud',
  'hyperscaler',
  'basic',
  'balanced',
  'flagship',
]

/**
 * 예시 조직 조건으로 계산한 결과임을 알리고, 내 조건으로 계산하는 3단계와 용어 설명을 표시한다(N-9, UX-18, UX-19).
 * 조직 조건을 바꾸면 요약 화면이 표시하지 않는다.
 */
export function ExampleNotice({ editHref }: { readonly editHref?: string }) {
  const copy = COPY.exampleNotice
  return (
    <section aria-label={copy.label} className={styles.notice}>
      <div className={styles.head}>
        <span className={styles.badge}>{copy.badge}</span>
        <p className={styles.body}>{copy.body}</p>
      </div>
      <ol aria-label={copy.stepsLabel} className={styles.steps}>
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <div className={styles.foot}>
        {editHref === undefined ? null : (
          <Link className={styles.edit} href={editHref}>
            {copy.edit}
          </Link>
        )}
        <div role="group" aria-label={copy.termsLabel} className={styles.terms}>
          <span className={styles.termsLabel}>{copy.termsLabel}</span>
          {TERMS.map((term) => (
            <TermTooltip key={term} term={term} />
          ))}
        </div>
      </div>
    </section>
  )
}
