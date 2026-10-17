import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ServiceScreen } from '@/presentation/enterprise/service-screen'
import { PortfolioScreen } from '@/presentation/enterprise/portfolio-screen'
import { createDemoService } from '@/application/enterprise/demo-screen-data'
import { createDemoPortfolioScreen } from '@/application/enterprise/demo-portfolio'
import { ServerDemoClient } from '@/app/enterprise/server-demo-client'
import {
  DemoActualsClient,
  DemoContractClient,
  DemoEconomicsClient,
  DemoOperationsClient,
  DemoProductClient,
} from '@/app/enterprise/demo-screen-clients'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))

describe('전사 화면의 Main 공통 탭 연결', () => {
  it('서버 검토 탭은 연결 오류를 유지하면서 선택한 화면을 주소와 세션에 기록합니다', async () => {
    const user = userEvent.setup()
    const previousUrl = window.location.href
    const previousView = sessionStorage.getItem('enterprise-server-view')
    vi.stubEnv('NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT', '65530')
    try {
      render(<ServerDemoClient embedded />)
      const connectionError = await screen.findByText(
        '이 합성 검증 공간은 지정한 전용 localhost 시험 서버에서 실행합니다.',
      )
      expect(connectionError).toHaveAttribute('role', 'alert')
      const actuals = screen.getByRole('tab', { name: '실적·경제성' })
      await user.click(actuals)
      expect(actuals).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tabpanel', { name: '실적·경제성' })).toHaveAttribute(
        'id',
        actuals.getAttribute('aria-controls'),
      )
      expect(new URL(window.location.href).searchParams.get('reviewView')).toBe('실적·경제성')
      expect(sessionStorage.getItem('enterprise-server-view')).toBe('실적·경제성')
      expect(connectionError).toHaveTextContent('전용 localhost 시험 서버')
    } finally {
      window.history.replaceState(window.history.state, '', previousUrl)
      if (previousView === null) sessionStorage.removeItem('enterprise-server-view')
      else sessionStorage.setItem('enterprise-server-view', previousView)
      vi.unstubAllEnvs()
    }
  })

  it('업무 상세는 선택한 탭만 Tab 순서에 두고 방향키와 Home·End로 패널을 바꿉니다', async () => {
    const user = userEvent.setup()
    render(<ServiceScreen dto={createDemoService()} />)
    const first = screen.getByRole('tab', { name: '개요' })
    const last = screen.getByRole('tab', { name: '자원·계약' })
    first.focus()
    await user.keyboard('{End}')
    expect(last).toHaveFocus()
    expect(last).toHaveAttribute('aria-selected', 'true')
    expect(first).toHaveAttribute('tabindex', '-1')
    const panel = screen.getByRole('tabpanel', { name: '자원·계약' })
    expect(last).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', last.id)
    await user.keyboard('{ArrowRight}')
    expect(first).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: '업무 단계' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(first).toHaveFocus()
  })

  it.each([
    ['실적 자료', DemoActualsClient],
    ['계약 계획', DemoContractClient],
    ['비용 명세', DemoEconomicsClient],
    ['업무 운영', DemoOperationsClient],
    ['상품 조건', DemoProductClient],
  ])('%s의 모든 선택 탭은 자기 패널과 연결됩니다', (_, Client) => {
    render(<Client />)
    const lists = screen.getAllByRole('tablist')
    expect(lists.length).toBeGreaterThan(0)
    for (const list of lists) {
      const selected = within(list).getByRole('tab', { selected: true })
      const panel = document.getElementById(selected.getAttribute('aria-controls')!)
      expect(panel).toHaveAttribute('role', 'tabpanel')
      expect(panel).toHaveAttribute('aria-labelledby', selected.id)
      expect(
        within(list)
          .getAllByRole('tab')
          .filter((tab) => tab.tabIndex === 0),
      ).toEqual([selected])
    }
  })

  it('투자 비교를 두 개 열어도 근거 탭의 초점과 ID가 다른 화면으로 이동하지 않습니다', async () => {
    const user = userEvent.setup()
    const props = {
      dto: createDemoPortfolioScreen(),
      onToggle: vi.fn(),
      onSelectAll: vi.fn(),
      onLoadComparison: vi.fn(),
    }
    render(
      <>
        <PortfolioScreen {...props} />
        <PortfolioScreen {...props} />
      </>,
    )
    const lists = screen.getAllByRole('tablist', { name: '합성 근거 자료 종류' })
    const second = within(lists[1]!)
    const cost = second.getByRole('tab', { name: /원가·계약/ })
    cost.focus()
    await user.keyboard('{End}')
    const quality = second.getByRole('tab', { name: /품질 자료/ })
    expect(quality).toHaveFocus()
    expect(quality).toHaveAttribute('aria-selected', 'true')
    expect(within(lists[0]!).getByRole('tab', { name: /원가·계약/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const panels = screen.getAllByRole('tabpanel')
    expect(new Set(panels.map((panel) => panel.id)).size).toBe(panels.length)
  })
})
