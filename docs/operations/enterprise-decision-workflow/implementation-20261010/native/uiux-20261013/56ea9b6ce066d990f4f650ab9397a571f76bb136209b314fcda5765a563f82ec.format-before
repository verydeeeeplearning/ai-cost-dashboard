import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerNavigationGuard } from '@/app/enterprise/server/server-navigation-guard'

const { push, allowed } = vi.hoisted(() => ({ push: vi.fn(), allowed: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/presentation/enterprise/server-screen-navigation', () => ({
  ServerScreenNavigation: ({
    onNavigate,
  }: {
    onNavigate: (href: string, event: { preventDefault(): void }) => void
  }) => (
    <button
      onClick={() => {
        const preventDefault = vi.fn()
        onNavigate('/enterprise/synthetic-server/screens/contracts', { preventDefault })
        if (!preventDefault.mock.calls.length) allowed()
      }}
    >
      계약 조건으로 이동
    </button>
  ),
}))

describe('S 투자 편집 중 명시적인 화면 이동', () => {
  beforeEach(() => vi.clearAllMocks())
  it('수정하지 않았다면 추가 확인 없이 기존 링크 이동을 허용합니다', async () => {
    render(<ServerNavigationGuard screenId="portfolio" dirty={false} />)
    await userEvent.click(screen.getByRole('button', { name: '계약 조건으로 이동' }))
    expect(allowed).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('취소하면 초안과 URL을 유지하며 이동 링크로 초점을 돌립니다', async () => {
    render(<ServerNavigationGuard screenId="portfolio" dirty />)
    const link = screen.getByRole('button', { name: '계약 조건으로 이동' })
    await userEvent.click(link)
    const dialog = screen.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })
    expect(allowed).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: '계속 편집' }))
    expect(push).not.toHaveBeenCalled()
    expect(link).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('변경을 버리는 명시적 확인 뒤 목적지로 한 번 이동합니다', async () => {
    render(<ServerNavigationGuard screenId="portfolio" dirty />)
    await userEvent.click(screen.getByRole('button', { name: '계약 조건으로 이동' }))
    await userEvent.click(screen.getByRole('button', { name: '변경을 버리고 이동' }))
    expect(push).toHaveBeenCalledExactlyOnceWith('/enterprise/synthetic-server/screens/contracts')
  })
  it('Escape의 dialog cancel도 이동을 실행하지 않습니다', async () => {
    render(<ServerNavigationGuard screenId="portfolio" dirty />)
    await userEvent.click(screen.getByRole('button', { name: '계약 조건으로 이동' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: false, cancelable: true }))
    expect(push).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
