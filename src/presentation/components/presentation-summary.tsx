'use client'

import { useId, useRef } from 'react'
import { COPY } from '@/presentation/copy'
import type { ReportBriefView } from '@/presentation/view-models/report-view'
import styles from './presentation-summary.module.css'

/**
 * 요약 화면의 발표 보기다(UX-32). 결론 아래에 승인 대상(업무별 배포 방식), 필요 예산과 가정 범위, 결론이 달라지는 조건
 * 4개 이하의 3구역을 큰 글자로 표시하고, 전체 화면 버튼으로 발표 요약만 화면 전체에 표시한다. 기준안 대비 차이는 실적과
 * 연결하지 않은 예상 비용 차이이므로 필요 예산보다 작게 표시한다. 내용은 임원 요약과 같은 읽기 모델에서 만든다.
 */
export function PresentationSummary({
  brief,
  basisNote,
  approval,
}: {
  readonly brief: ReportBriefView
  /** 요약 화면의 계산 기준 안내다. 추천 조합 기준으로 표시할 때만 지정한다. */
  readonly basisNote?: string
  /**
   * 승인 기준인 현재 선택 조합의 누적 비용과 계산 실행 ID다. 추천 조합 기준으로 표시할 때만 지정하며, 누적 비용은 필요
   * 예산과 같은 크기로 병기하고, 업무별 목록의 제목을 '추천 조합(미확정)'으로 바꾼다. 또한 회의에서 인용하는 실행 ID는
   * 저장하지 않은 추천 조합의 ID가 아니라 승인 기준의 ID로 표시한다.
   */
  readonly approval?: { readonly total: string; readonly runId: string }
}) {
  const labelId = useId()
  const slide = useRef<HTMLElement>(null)
  const copy = COPY.summaryPage.presentation
  const sections = COPY.reportPage.brief.sections
  // 승인 대상은 결론의 업무별 선택('업무: 배포 방식')이다.
  const targets = brief.conclusion?.text.selection ?? []
  const targetsLabel = approval === undefined ? copy.targets : copy.recommendedTargets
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
              copy.runId(approval?.runId ?? brief.runId),
            ]
              .filter((part) => part !== undefined)
              .join(' · ')}
          </p>
        </div>
      )}
      <div className={styles.zones}>
        {targets.length === 0 ? null : (
          <div className={styles.zone}>
            <p className={styles.figureLabel}>{targetsLabel}</p>
            <ul aria-label={targetsLabel} className={styles.targets}>
              {targets.map((item) => (
                <li key={item}>
                  <TargetItem text={item} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className={`${styles.zone} ${styles.figure}`}>
          <p className={styles.figureLabel}>{sections.budget}</p>
          <p className={styles.value}>{brief.budget.value}</p>
          <p className={styles.note}>{brief.budget.label}</p>
          {/* 가정 범위는 위 필요 예산과 같은 조합의 범위이므로, 승인 기준 금액보다 앞에 둔다. */}
          {brief.range === undefined ? null : (
            <p className={styles.range} data-testid="presentation-range">
              {brief.range}
            </p>
          )}
          {approval === undefined ? null : (
            <div className={styles.approval} data-testid="presentation-approval">
              <p className={styles.figureLabel}>{copy.approval}</p>
              <p className={styles.value}>{approval.total}</p>
            </div>
          )}
          <div className={styles.difference}>
            <p className={styles.note}>{copy.difference}</p>
            <p className={styles.differenceValue}>{brief.savings.value}</p>
            <p className={styles.note}>{brief.savings.label}</p>
          </div>
        </div>
        <div className={styles.zone}>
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
      </div>
    </section>
  )
}

/** 승인 대상 '업무: 배포 방식'을 업무 이름과 배포 방식으로 나눠 표시한다. 읽는 문장은 원문과 같다. */
function TargetItem({ text }: { readonly text: string }) {
  const index = text.indexOf(': ')
  if (index < 0) return <>{text}</>
  return (
    <>
      <span className={styles.workload}>{text.slice(0, index + 1)}</span>{' '}
      <strong>{text.slice(index + 2)}</strong>
    </>
  )
}
