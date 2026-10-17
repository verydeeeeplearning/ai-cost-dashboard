'use client'

import { useMemo } from 'react'
import { createDemoPortfolioScreen } from '@/application/enterprise/demo-portfolio'
import { usePortfolioDemoState } from '../../../demo-state'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { PortfolioScreen } from '@/presentation/enterprise/portfolio-screen'
import { DemoStorageFeedback } from '../../../demo-storage-feedback'
import { ScreenLink, ScreenNotice } from '@/presentation/enterprise/screen-primitives'

/** 공개 합성 시연만 브라우저 저장 port에 연결합니다. 고객 API는 호출하지 않습니다. */
export function PortfolioClient() {
  const store = usePortfolioDemoState()
  const { selected, setSelected, query, setQuery } = store
  const dto = useMemo(() => createDemoPortfolioScreen(selected), [selected])
  if (store.dataset !== 'PF-Q4')
    return (
      <ScreenNotice title="다른 시연 자료 범위입니다">
        {store.dataset}의 자료를 PF-Q4 투자 조합에 합산하지 않습니다.
      </ScreenNotice>
    )
  const saved = store.state?.reviews.at(-1)
  const dirty = Boolean(
    saved &&
    JSON.stringify([...selected].sort()) !== JSON.stringify([...saved.input.selectedCodes].sort()),
  )
  const context = store.storageConnected
    ? {
        ...dto,
        actions: {
          ...dto.actions,
          freeze: {
            available: false as const,
            reason: '이 브라우저의 시연 검토안입니다. 서버 영속화·투자 승인이 아닙니다.',
          },
        },
      }
    : dto
  return (
    <EnterpriseShell
      dto={context}
      statusLabel={dirty ? '편집 중 · 변경' : '편집 중'}
      action={
        store.storageConnected
          ? {
              label: '시연 검토안 저장',
              disabled: store.loading || store.saving || store.error?.code === 'CORRUPT_FORMAT',
              onClick: () => void store.saveReview(),
            }
          : undefined
      }
    >
      <DemoStorageFeedback />
      {saved && (
        <p>
          {dirty
            ? '현재 입력은 저장된 시연 검토안과 다릅니다. 옛 고정본은 바뀌지 않았습니다.'
            : '저장된 시연 검토안과 같은 선택입니다.'}{' '}
          <ScreenLink href={`/enterprise/demo/portfolios/q4-review/review?review=${saved.id}`}>
            저장된 시연 검토안 열기
          </ScreenLink>
        </p>
      )}
      <PortfolioScreen
        dto={dto}
        query={query}
        onQueryChange={setQuery}
        onSaveReview={store.storageConnected ? () => void store.saveReview() : undefined}
        canSaveReview={!store.loading && store.error?.code !== 'CORRUPT_FORMAT'}
        saving={store.saving}
        onToggle={(code) =>
          setSelected((previous) =>
            previous.includes(code)
              ? previous.filter((item) => item !== code)
              : [...previous, code],
          )
        }
        onSelectAll={(all) => setSelected(all ? ['A', 'B', 'C', 'S'] : [])}
        onLoadComparison={() => setSelected(dto.comparison.codes)}
      />
    </EnterpriseShell>
  )
}
