import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import { ActualsScreen } from '@/presentation/enterprise/actuals-screen'
import {
  EnterpriseState,
  type EnterpriseStateCode,
} from '@/presentation/enterprise/enterprise-state'
import { FrozenReviewReport } from '@/presentation/enterprise/frozen-review-report'
import { createDemoCashPlan } from '@/application/enterprise/demo-economics'
import { createDemoPortfolioScreen } from '@/application/enterprise/demo-portfolio'
import {
  previewDemoActuals,
  DEMO_ACTUALS_FIXTURE,
} from '@/application/enterprise/demo-observations'
import type { DemoWorkspaceFeedback } from '@/application/enterprise/dtos/demo-workspace'
function store(): DemoWorkspaceFeedback {
  return {
    state: {
      format: 'ai-cost-dashboard/browser-demo-workspace',
      version: 1,
      scope: 'B-CASH',
      generation: 0,
      documents: [],
    },
    loading: false,
    saving: false,
    error: '',
    message: '',
    save: vi.fn(async () => true),
    reload: vi.fn(async () => {}),
  }
}
describe('실적 화면 저장과 상태 경계', () => {
  it('미리보기와 취소는 저장하지 않고 잘못된 행의 확정은 비활성이다', async () => {
    const user = userEvent.setup(),
      workspace = store()
    render(
      <ActualsScreen
        dto={createDemoCashPlan()}
        store={workspace}
        onPreview={previewDemoActuals}
        onLoadFixture={(kind) => DEMO_ACTUALS_FIXTURE[kind]}
      />,
    )
    await user.click(screen.getByRole('button', { name: '합성 청구 예시 불러오기' }))
    await user.click(screen.getByRole('button', { name: '자료 미리보기' }))
    expect(screen.getByRole('region', { name: '합성 자료 미리보기' })).toHaveTextContent(
      '2,000,000원',
    )
    expect(workspace.save).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '미리보기 취소 · 입력 유지' }))
    expect(screen.getByRole('textbox', { name: '합성 CSV 입력' })).toHaveValue(
      DEMO_ACTUALS_FIXTURE.billing,
    )
    await user.clear(screen.getByRole('textbox', { name: '합성 CSV 입력' }))
    await user.type(
      screen.getByRole('textbox', { name: '합성 CSV 입력' }),
      'sourceRecordKey,value\nx,-1',
    )
    await user.click(screen.getByRole('button', { name: '자료 미리보기' }))
    expect(screen.getByRole('alert')).toHaveTextContent('2행')
    expect(screen.getByRole('button', { name: '시연 자료 확정 확인' })).toBeDisabled()
  })
  it.each(['K01', 'K02', 'K03', 'K04', 'K05', 'K06', 'K07', 'K08', 'K09'] as EnterpriseStateCode[])(
    '%s 상태는 이전 금액·순위·임의의 0 KPI를 노출하지 않는다',
    (code) => {
      const view = render(<EnterpriseState code={code} />)
      expect(view.container.querySelector(`[data-enterprise-state="${code}"]`)).toBeInTheDocument()
      expect(view.container).not.toHaveTextContent('5,000,000')
      expect(view.container).not.toHaveTextContent('0원')
    },
  )
  it('P01은 같은 조합과 품질 미확인·승인 전을 표시하고 인쇄를 명시적으로 실행한다', async () => {
    const user = userEvent.setup(),
      print = vi.fn()
    render(<FrozenReviewReport dto={createDemoPortfolioScreen()} selections={[]} onPrint={print} />)
    expect(screen.getByRole('region', { name: 'AI 투자 검토서' })).toHaveTextContent('10,000,000원')
    expect(screen.getByRole('region', { name: 'AI 투자 검토서' })).toHaveTextContent('130시간')
    expect(screen.getByRole('region', { name: 'AI 투자 검토서' })).toHaveTextContent('품질 미확인')
    await user.click(screen.getByRole('button', { name: '브라우저 인쇄' }))
    expect(print).toHaveBeenCalledOnce()
  })
})
