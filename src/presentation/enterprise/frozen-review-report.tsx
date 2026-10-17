'use client'
import type { PortfolioScreenDto } from '@/application/enterprise/dtos/portfolio-screen'
import type {
  DemoReviewDocument,
  DemoSelectionRecord,
} from '@/application/enterprise/dtos/demo-review'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'
export function FrozenReviewReport({
  dto,
  review,
  selections,
  onPrint,
}: {
  readonly dto: PortfolioScreenDto
  readonly review?: DemoReviewDocument
  readonly selections: readonly DemoSelectionRecord[]
  readonly onPrint: () => void
}) {
  const fixed = review?.screen.current ?? dto.comparison,
    selection = selections.filter((item) => item.reviewId === review?.id).at(-1)
  return (
    <ScreenPanel title="AI 투자 검토서" className={styles.reportRoot}>
      <p>
        {review ? '브라우저 고정 저장본' : '고정 검토 예시'} · 2026년 4분기 ·{' '}
        {fixed.codes.join('+')} · 초기 현금 기준 · KRW
      </p>
      <details open>
        <summary>보고서 자료 근거</summary>
        <p>입력 원천: PF-Q4-r1 · 후보·공통 비용의 예시 입력 · 품질 정의 미확인</p>
        <p>실제 고객 계약·승인·지급·실현 성과를 뜻하지 않습니다.</p>
        <p>엔진 {review?.evaluation.engineVersion ?? '참고 예시'}</p>
      </details>
      <dl className={styles.definition}>
        <div>
          <dt>추가 현금 계획</dt>
          <dd>{amount(fixed.cash.amount)}원</dd>
        </div>
        <div>
          <dt>엔지니어 시간</dt>
          <dd>{fixed.humanHours}시간</dd>
        </div>
        <div>
          <dt>승인 범위</dt>
          <dd>투자 한도 승인 전 · 프로젝트 예산 미연결</dd>
        </div>
        <div>
          <dt>고정 평가 ID</dt>
          <dd>{review?.id ?? '참고 예시 · 미저장'}</dd>
        </div>
        <div>
          <dt>입력 지문</dt>
          <dd className={styles.hash}>{review?.fingerprint ?? '참고 예시'}</dd>
        </div>
        <div>
          <dt>저장된 선택 이유</dt>
          <dd>{selection?.reason ?? '선택 이유 미기록'}</dd>
        </div>
      </dl>
      <ScreenNotice title="전체 TCA·실현 성과가 아닙니다">
        품질 미확인 · 실제 서명·승인·지급 완료를 나타내지 않습니다. 서버 보고서 저장과 내보내기는
        연결되지 않았습니다.
      </ScreenNotice>
      <div className={styles.actions}>
        <ScreenAction onClick={onPrint}>브라우저 인쇄</ScreenAction>
      </div>
    </ScreenPanel>
  )
}
