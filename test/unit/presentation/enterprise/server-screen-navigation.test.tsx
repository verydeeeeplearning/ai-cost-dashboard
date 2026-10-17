import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ServerScreenNavigation } from '@/presentation/enterprise/server-screen-navigation'
import { serverScreenNames } from '@/presentation/enterprise/server-screen-definitions'
import type { EnterpriseShellWorkspaceContext } from '@/application/enterprise/dtos/ui-editing'

const context: EnterpriseShellWorkspaceContext = {
  scope: { organizationId: 'organization-navigation', dataMode: 'demo' },
  service: { id: 'revision-navigation', entityId: 'service-navigation', name: '합성 업무' },
  period: { start: '2026-10-01', end: '2027-01-01', timeZone: 'Asia/Seoul' },
  boundary: { reportingCurrency: 'KRW', recognitionBasis: 'period_cost' },
  baseline: { baselineAlternativeRevisionId: null },
}

describe('S 화면의 명시적 이동', () => {
  it('기본으로 접힌 네이티브 메뉴에 현재 화면과 11개 실제 링크를 제공합니다', () => {
    const { container } = render(<ServerScreenNavigation screenId="portfolio" context={context} />)
    const details = container.querySelector('details')!
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')?.textContent).toContain('화면 이동')
    expect(details.querySelector('summary')?.textContent).toContain(serverScreenNames.portfolio)
    const links = details.querySelectorAll('a')
    expect(links).toHaveLength(11)
    for (const [id, label] of Object.entries(serverScreenNames)) {
      const link = Array.from(links).find((item) => item.textContent === label)!
      expect(link).toBeDefined()
      const url = new URL(link.href)
      expect(url.pathname).toBe(`/enterprise/synthetic-server/screens/${id}`)
      expect(url.searchParams.get('organizationId')).toBe(context.scope.organizationId)
      expect(url.searchParams.get('dataMode')).toBe('demo')
      expect(url.searchParams.get('serviceRevisionId')).toBe(context.service.id)
      expect(url.searchParams.has('fingerprint')).toBe(false)
      expect(link.getAttribute('aria-current')).toBe(id === 'portfolio' ? 'page' : null)
    }
    expect(details.querySelector('select')).toBeNull()
  })

  it('업무·운영·검토 그룹이 각각 해당 목적지를 보존합니다', () => {
    render(<ServerScreenNavigation screenId="overview" />)
    for (const [group, ids] of [
      ['업무와 비교', ['overview', 'service', 'comparison', 'economics']],
      ['운영과 투자', ['operations', 'resources', 'contracts', 'portfolio']],
      ['검토와 자료', ['reviews', 'actuals', 'product']],
    ] as const) {
      const region = screen.getByRole('group', { name: group, hidden: true })
      expect(within(region).getAllByRole('link', { hidden: true })).toHaveLength(ids.length)
      for (const id of ids)
        expect(
          within(region).getByText(serverScreenNames[id]).closest('a')?.getAttribute('href'),
        ).toBe(`/enterprise/synthetic-server/screens/${id}`)
    }
  })

  it('방향키는 목적지를 선택하지 않으며 네이티브 summary와 링크를 키보드로 탐색합니다', async () => {
    const user = userEvent.setup()
    const { container } = render(<ServerScreenNavigation screenId="overview" />)
    const details = container.querySelector('details')!
    const summary = details.querySelector('summary')!
    summary.focus()
    await user.keyboard('{ArrowDown}')
    expect(details.open).toBe(false)
    expect(document.activeElement).toBe(summary)
    // jsdom은 summary의 Enter/Space 기본 펼침을 구현하지 않습니다. 실제 기본 동작은 브라우저에서 확인합니다.
    details.open = true
    await user.tab()
    expect(document.activeElement?.tagName).toBe('A')
    expect(document.activeElement?.getAttribute('href')).toContain('/screens/overview')
  })
})
