import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BudgetScreen } from '@/presentation/components/platform/budget-screen'
import { BaselineReasonDialog } from '@/presentation/components/platform/baseline-reason-dialog'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { platformBudgetViews } from '../../../support/platform-budget-views'

const callbacks = () => ({
  onSelectBaseline: vi.fn(),
  onApprove: vi.fn(async () => undefined),
  onWithdraw: vi.fn(async () => undefined),
  onConflict: vi.fn(),
})
describe('승인 예산 화면', () => {
  it('승인이 없으면, 개정 이력에서 승인하도록 안내한다', async () => {
    const f = await platformBudgetViews()
    render(
      <BudgetScreen
        project={f.project}
        baselines={{ current: null, history: [] }}
        comparison={null}
        canApprove
        {...callbacks()}
      />,
    )
    expect(
      screen.getByText('승인 예산이 없다. 개정 이력에서 완전한 실행을 승인한다.'),
    ).toBeInTheDocument()
  })
  it('비교할 수 없으면, 차단 사유를 표시하고 금액 표를 표시하지 않는다', async () => {
    const f = await platformBudgetViews()
    render(
      <BudgetScreen
        project={f.project}
        baselines={f.baselines}
        comparison={{
          ...f.comparison,
          comparable: false,
          issues: [{ code: 'HORIZON_MISMATCH', details: {} }],
        }}
        canApprove
        {...callbacks()}
      />,
    )
    expect(screen.getByText('기간 구성이 달라 비교할 수 없다.')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '승인 예산과 전망' })).not.toBeInTheDocument()
  })
  it.each([
    ['no_change', '같은 조건'],
    ['assumption_change', '사용량 가정 변경'],
    ['price_refresh', '가격 갱신'],
    ['engine_change', '계산 엔진 변경'],
    ['mixed_change', '여러 조건 변경'],
  ] as const)('%s의 비교 문구를 표시한다', async (kind, label) => {
    const f = await platformBudgetViews()
    render(
      <BudgetScreen
        project={f.project}
        baselines={f.baselines}
        comparison={{ ...f.comparison, kind }}
        canApprove
        {...callbacks()}
      />,
    )
    expect(screen.getByText(label)).toBeInTheDocument()
  })
  it('기준 0의 증감률은 적용 불가이고, 권한이 없으면 승인 안내를 표시한다', async () => {
    const f = await platformBudgetViews()
    if (!f.comparison.comparable) throw new Error('비교 가능한 시험 자료가 필요하다')
    render(
      <BudgetScreen
        project={f.project}
        baselines={f.baselines}
        comparison={{
          ...f.comparison,
          cumulative: {
            ...f.comparison.cumulative,
            changeRate: { status: 'not_applicable', reasonCode: 'ZERO_BUDGET' },
          },
        }}
        canApprove={false}
        {...callbacks()}
      />,
    )
    expect(screen.getByText(/적용 불가/)).toBeInTheDocument()
    expect(screen.getByText('승인과 철회에는 예산 승인자 역할이 필요하다.')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '전망을 승인 예산으로 승인' }),
    ).not.toBeInTheDocument()
  })
  it.each(['approve', 'withdraw'] as const)(
    '%s 창은 사유가 필수이고, 같은 요청 재시도는 같은 멱등 키다',
    async (mode) => {
      const onSubmit = vi.fn<(reason: string, key: string) => Promise<void>>(async () => {
        throw new PlatformApiError(503, {
          code: 'DATABASE_UNAVAILABLE',
          message: '일시 실패',
          retryable: true,
        })
      })
      render(<BaselineReasonDialog mode={mode} onSubmit={onSubmit} onClose={vi.fn()} />)
      const submit = screen.getByRole('button', {
        name: mode === 'approve' ? '승인하기' : '철회하기',
      })
      expect(submit).toBeDisabled()
      fireEvent.change(screen.getByRole('textbox', { name: '사유' }), {
        target: { value: '확인 사유' },
      })
      fireEvent.click(submit)
      await screen.findByRole('alert')
      fireEvent.click(submit)
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2))
      expect(onSubmit.mock.calls[0]).toEqual(onSubmit.mock.calls[1])
    },
  )
  it('승인 충돌은 현재 승인을 확인하도록 안내한다', async () => {
    render(
      <BaselineReasonDialog
        mode="approve"
        onSubmit={async () => {
          throw new PlatformApiError(409, {
            code: 'BASELINE_CONFLICT',
            message: '다른 사용자가 승인 예산을 먼저 변경했다.',
          })
        }}
        onClose={vi.fn()}
        onConflict={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByRole('textbox', { name: '사유' }), { target: { value: '승인' } })
    fireEvent.click(screen.getByRole('button', { name: '승인하기' }))
    expect(await screen.findByRole('button', { name: '현재 승인 확인' })).toBeInTheDocument()
  })
})
