'use client'

import { useId, useRef } from 'react'
import { COPY } from '@/presentation/copy'
import type { ReportBriefView } from '@/presentation/view-models/report-view'
import styles from './presentation-summary.module.css'

/**
 * 요약 화면의 발표 보기다(UX-32). 결론, 필요 예산, 절감액, 결론이 달라지는 조건 4개 이하를 큰 글자로 표시하고, 전체 화면
 * 버튼으로 발표 요약만 화면 전체에 표시한다. 내용은 임원 요약과 같은 읽기 모델에서 만든다.
 */
export function PresentationSummary({
  brief,
  basisNote,
}: {
  readonly brief: ReportBriefView
  /** 요약 화면의 계산 기준 안내다. 추천 조합 기준으로 표시할 때만 지정한다. */
  readonly basisNote?: string
}) {
  const labelId = useId()
  const slide = useRef<HTMLElement>(null)
  const copy = COPY.summaryPage.presentation
  const sections = COPY.reportPage.brief.sections
  const openFullscreen = () => {
    void slide.current?.requestFullscreen?.().catch(() => undefined)
  }
  return (
    <section ref={slide} aria-labelledby={labelId} className={styles.slide}>
      <div className={styles.top}>
        <div className={styles.heading}>
          <p id={labelId} className={styles.label}>
            {copy.label}
          </p>
          {/* 회의 화면에 띄워도 예시 금액을 조직의 예상 비용으로 읽지 않도록 예시 표시를 둔다. */}
          {brief.example === true ? (
            <span className={styles.example}>{COPY.exampleNotice.badge}</span>
          ) : null}
        </div>
        <button type="button" className={styles.fullscreen} onClick={openFullscreen}>
          {copy.fullscreen}
        </button>
      </div>
      {brief.conclusion === undefined ? null : (
        <div className={styles.conclusion}>
          <span className={styles.status}>{brief.conclusion.text.status}</span>
          <h2 className={styles.headline}>{brief.conclusion.text.headline}</h2>
          {basisNote === undefined ? null : (
            <p className={styles.basis} data-testid="presentation-basis">
              {basisNote}
            </p>
          )}
          <p className={styles.caveat} data-testid="presentation-caveat">
            {[
              COPY.reportPage.brief.priceAsOf(brief.priceAsOf),
              brief.priceStatus,
              brief.uncertainty,
            ]
              .filter((part) => part !== undefined)
              .join(' · ')}
          </p>
        </div>
      )}
      <div className={styles.figures}>
        <div className={styles.figure}>
          <p className={styles.figureLabel}>{sections.budget}</p>
          <p className={styles.value}>{brief.budget.value}</p>
          <p className={styles.note}>{brief.budget.label}</p>
        </div>
        <div className={styles.figure}>
          <p className={styles.figureLabel}>{sections.savings}</p>
          <p className={styles.value}>{brief.savings.value}</p>
          <p className={styles.note}>{brief.savings.label}</p>
        </div>
      </div>
      <div className={styles.conditions}>
        <p className={styles.figureLabel}>{sections.conditions}</p>
        {brief.conditions.length === 0 ? (
          <p className={styles.note}>{COPY.reportPage.brief.noConditions}</p>
        ) : (
          <ul aria-label={sections.conditions} className={styles.list}>
            {brief.conditions.map((condition) => (
              <li key={condition}>{condition}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
