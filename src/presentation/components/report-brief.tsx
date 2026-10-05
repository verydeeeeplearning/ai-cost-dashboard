import { useId, type ReactNode } from 'react'
import { COPY } from '@/presentation/copy'
import type { ReportBriefView } from '@/presentation/view-models/report-view'
import styles from './report-brief.module.css'

/**
 * 임원 요약 1쪽 문서다(N-7). 결론, 필요 예산, 절감액, 조건부 사유, 결론이 달라지는 조건, 확정에 필요한 항목, 가격 확인일을
 * A4 1쪽에 표시한다. 문장과 금액은 보고서와 같은 읽기 모델(`reportBrief`)에서 만든다.
 */
export function ReportBrief({ brief }: { readonly brief: ReportBriefView }) {
  const titleId = useId()
  const copy = COPY.reportPage.brief
  const { sections } = copy
  return (
    <article
      aria-labelledby={titleId}
      className={styles.sheet}
      data-print-document="brief"
      data-testid="brief-sheet"
    >
      <header className={styles.header}>
        {brief.example === true ? (
          <span className={styles.example}>{COPY.exampleNotice.badge}</span>
        ) : null}
        <h1 id={titleId} className={styles.title}>
          {copy.title}
        </h1>
        <p className={styles.subtitle}>{brief.subtitle}</p>
        <p className={styles.meta}>
          {copy.priceAsOf(brief.priceAsOf)}
          {brief.priceStatus === undefined ? null : ` · ${brief.priceStatus}`} ·{' '}
          {copy.runId(brief.runId)}
        </p>
      </header>
      {brief.adoptedImprovements === undefined ? null : (
        <p className={styles.note}>
          채택한 개선 규칙: {brief.adoptedImprovements.join(' · ')}. 원본 수요에 한 번 적용한
          금액이다. 처리 분기는 상세 보고서에서 확인한다.
        </p>
      )}
      <Block title={sections.conclusion} className={styles.conclusion}>
        {brief.conclusion === undefined ? null : (
          <>
            <span className={styles.status} data-status={brief.conclusion.status}>
              {brief.conclusion.text.status}
            </span>
            <p className={styles.headline}>{brief.conclusion.text.headline}</p>
          </>
        )}
      </Block>
      <div className={styles.figures}>
        <Block title={sections.budget} className={styles.figure}>
          <p className={styles.value}>{brief.budget.value}</p>
          <p className={styles.note}>{brief.budget.label}</p>
        </Block>
        <Block title={sections.savings} className={styles.figure}>
          <p className={styles.value}>{brief.savings.value}</p>
          <p className={styles.note}>{brief.savings.label}</p>
        </Block>
      </div>
      <div className={styles.columns}>
        <Block title={sections.reasons}>
          <Items items={brief.reasons} empty={copy.noReasons} />
        </Block>
        <Block title={sections.conditions}>
          <Items items={brief.conditions} empty={copy.noConditions} />
        </Block>
      </div>
      <Block title={sections.toConfirm}>
        <Items items={brief.toConfirm} empty={copy.noConfirm} />
      </Block>
    </article>
  )
}

function Block({
  title,
  className,
  children,
}: {
  readonly title: string
  readonly className?: string
  readonly children: ReactNode
}) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className={className === undefined ? styles.block : `${styles.block} ${className}`}
    >
      <h2 id={headingId} className={styles.blockTitle}>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Items({ items, empty }: { readonly items: readonly string[]; readonly empty: string }) {
  if (items.length === 0) {
    return <p className={styles.empty}>{empty}</p>
  }
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
