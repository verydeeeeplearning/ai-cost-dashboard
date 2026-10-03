import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NavRailClient } from '@/app/shell-client'
import { NavRail } from '@/presentation/components/nav-rail'

const mocks = vi.hoisted(() => ({ pathname: vi.fn(), store: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: mocks.pathname }))
vi.mock('@/presentation/state/scenario-store', () => ({ useScenarioStore: mocks.store }))
vi.mock('@/app/app-services', () => ({
  container: {},
  screenQuery: () => '?rev=stored-revision',
  buildShareUrl: vi.fn(),
  currentOrganizationId: vi.fn(),
}))
vi.mock('next/dynamic', () => ({
  default: () => (props: ComponentProps<typeof NavRail>) => <NavRail {...props} />,
}))

describe('실적 메뉴의 프로젝트 문맥', () => {
  beforeEach(() => {
    mocks.pathname.mockReturnValue('/models')
    mocks.store.mockReturnValue({ state: { status: 'draft' } })
  })
  it.each([false, true])(
    '프로젝트 없는 검토의 인증 설정 %s는 프로젝트 선택으로 이동한다',
    (authEnabled) => {
      render(<NavRailClient authEnabled={authEnabled} />)
      expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute('href', '/projects')
    },
  )
  it('현재 프로젝트 경로는 이전에 불러온 다른 프로젝트보다 우선한다', () => {
    mocks.pathname.mockReturnValue('/projects/current-project/budget')
    mocks.store.mockReturnValue({
      state: { status: 'ready', savedRevision: { projectId: 'previous-project' } },
    })
    render(<NavRailClient authEnabled />)
    expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute(
      'href',
      '/projects/current-project/actuals',
    )
  })
  it('저장한 개정의 모델 화면은 같은 프로젝트의 실적을 연다', () => {
    mocks.store.mockReturnValue({
      state: { status: 'ready', savedRevision: { projectId: 'saved-project' } },
    })
    render(<NavRailClient authEnabled />)
    expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute(
      'href',
      '/projects/saved-project/actuals',
    )
    expect(screen.getByRole('link', { name: '대안 비교' })).toHaveAttribute(
      'href',
      '/models?rev=stored-revision',
    )
  })
  it('프로젝트 목록에서는 이전 개정의 프로젝트로 이동하지 않는다', () => {
    mocks.pathname.mockReturnValue('/projects')
    mocks.store.mockReturnValue({
      state: { status: 'ready', savedRevision: { projectId: 'previous-project' } },
    })
    render(<NavRailClient authEnabled />)
    expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute('href', '/projects')
  })
})
