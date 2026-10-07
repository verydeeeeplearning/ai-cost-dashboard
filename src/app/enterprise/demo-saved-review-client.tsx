'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createDemoPortfolioScreen } from '@/application/enterprise/demo-portfolio'
import { demoScreenContext } from '@/application/enterprise/demo-screen-data'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ReviewScreen } from '@/presentation/enterprise/review-screen'
import {
  ScreenNotice,
  ScreenPanel,
  ScreenLink,
  formatScreenAmount as amount,
} from '@/presentation/enterprise/screen-primitives'
import { DemoStorageFeedback } from './demo-storage-feedback'
import { usePortfolioDemoState } from './demo-state'
import styles from '@/presentation/enterprise/screens.module.css'

export function DemoSavedReviewClient({ reviewId }: { readonly reviewId?: string }) {
  const store = usePortfolioDemoState(),
    router = useRouter(),
    [chosenId, setChosenId] = useState<string | null>(reviewId ?? null)
  const reviews = store.state?.reviews ?? [],
    review = chosenId ? reviews.find((item) => item.id === chosenId) : reviews.at(-1)
  if (store.dataset !== 'PF-Q4')
    return (
      <ScreenNotice title="다른 시연 자료 범위입니다">
        {store.dataset}에서 PF-Q4 고정본을 조회하거나 선택 기록으로 합산하지 않습니다.
      </ScreenNotice>
    )
  const dto = review?.screen ?? createDemoPortfolioScreen()
  const name = review ? review.screen.current.codes.join('+') : 'A+C+S'
  const context = {
    ...demoScreenContext(
      '고정 투자안 검토',
      `2026년 4분기 · ${name} · ${review ? '브라우저 시연 저장본' : '합성 참고 예시'}`,
      'PF-Q4',
    ),
    actions: {
      freeze: { reason: '브라우저 시연 기록입니다. 서버 영속화·투자 승인과 구분합니다.' },
    },
  }
  const current = createDemoPortfolioScreen(store.selected).current
  return (
    <EnterpriseShell
      dto={context}
      activeArea="investment"
      tabs={[]}
      statusLabel={review ? '시연 저장본 · 승인 전' : '고정 예시 · 미저장'}
      action={{ label: '편집 조합 보기', href: paths.portfolio }}
    >
      <DemoStorageFeedback />
      {reviews.length > 0 ? (
        <ScreenPanel title="이 브라우저의 시연 검토안">
          <label className={styles.form}>
            조회할 시연 검토안
            <select
              aria-label="조회할 시연 검토안"
              value={review?.id ?? ''}
              onChange={(event) => {
                setChosenId(event.target.value)
                router.replace(`${paths.review}?review=${event.target.value}`)
              }}
            >
              {reviews.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {index + 1}. {item.screen.current.codes.join('+')} ·{' '}
                  {amount(item.screen.current.cash.amount)}원 · {item.savedAt}
                </option>
              ))}
            </select>
          </label>
          {review && (
            <p>
              현재 편집 {current.codes.join('+')} {amount(current.cash.amount)}원·
              {current.humanHours}시간 / 저장본 {review.screen.current.codes.join('+')}{' '}
              {amount(review.screen.current.cash.amount)}원·{review.screen.current.humanHours}시간.
              편집 변경은 저장본에 자동 반영하지 않습니다.
            </p>
          )}
        </ScreenPanel>
      ) : (
        <ScreenNotice title="저장된 시연 검토안이 없습니다">
          아래는 승인된 합성 참고 예시입니다.{' '}
          <ScreenLink href={paths.portfolio}>S08에서 시연 검토안 저장</ScreenLink> 후 같은
          입력·결과를 조회할 수 있습니다.
        </ScreenNotice>
      )}
      {chosenId && !review && !store.loading && (
        <ScreenNotice title="지정한 시연 검토안을 찾지 못했습니다">
          다른 브라우저의 기록이나 보관·복구한 과거 기록일 수 있습니다. 현재 목록에서 직접 선택해
          주세요.
        </ScreenNotice>
      )}
      {store.loading ? (
        <ScreenNotice title="시연 고정 기록 조회 중">
          조회가 완료되면 선택 이유를 입력할 수 있습니다.
        </ScreenNotice>
      ) : (
        <ReviewScreen
          key={review?.id ?? 'example'}
          dto={dto}
          review={review}
          selections={store.state?.selections ?? []}
          requireStoredReview={store.storageConnected}
          saving={store.saving}
          onRecord={
            review && store.storageConnected
              ? (reason, conditions) => void store.saveSelection(review, reason, conditions)
              : undefined
          }
        />
      )}
    </EnterpriseShell>
  )
}
