import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ProjectList } from '@/presentation/components/platform/project-list'
import { platformProjectViews } from '../../../support/platform-project-views'

const props = () => ({
  organizationName: '내 조직',
  projects: [],
  canWrite: true,
  status: 'active' as const,
  onStatusChange: vi.fn(),
  onCreate: vi.fn(async () => undefined),
  onRetry: vi.fn(),
})
describe('프로젝트 목록', () => {
  it('로딩, 빈 상태와 오류의 동작을 표시한다', async () => {
    const p = props()
    const view = render(<ProjectList {...p} loading />)
    expect(screen.getByText('프로젝트를 불러오는 중이다.')).toBeInTheDocument()
    view.rerender(<ProjectList {...p} />)
    expect(screen.getByText(/첫 프로젝트를 만든다/)).toBeInTheDocument()
    view.rerender(<ProjectList {...p} error="저장소에 연결하지 못했다." />)
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(p.onRetry).toHaveBeenCalledOnce()
  })
  it('승인 예산이 없으면 없음이고, 조회자에게 새 프로젝트 버튼을 표시하지 않는다', async () => {
    const f = await platformProjectViews()
    render(<ProjectList {...props()} projects={[f.project]} canWrite={false} />)
    expect(
      screen.getByRole('table', { name: '프로젝트' }).querySelector('caption'),
    ).toHaveTextContent('프로젝트')
    expect(screen.getByText('없음')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '새 프로젝트' })).not.toBeInTheDocument()
    expect(screen.getByText('새 프로젝트를 만들려면, 편집자 역할이 필요하다.')).toBeInTheDocument()
  })
  it('새 프로젝트 창은 입력을 전달하고, 탭은 화살표로 전환한다', async () => {
    const p = props()
    render(<ProjectList {...p} />)
    await userEvent.click(screen.getByRole('button', { name: '새 프로젝트' }))
    await userEvent.type(screen.getByRole('textbox', { name: '프로젝트 이름' }), '고객 검토')
    await userEvent.click(screen.getByRole('button', { name: '프로젝트 만들기' }))
    expect(p.onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: '고객 검토', defaultCurrency: 'USD' }),
    )
    expect(screen.getByRole('tabpanel', { name: '진행 중' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '진행 중' })).toHaveAttribute(
      'aria-controls',
      screen.getByRole('tabpanel', { name: '진행 중' }).id,
    )
    screen.getByRole('tab', { name: '진행 중' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(p.onStatusChange).toHaveBeenCalledWith('archived')
  })
})
