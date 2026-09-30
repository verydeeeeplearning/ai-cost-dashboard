import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ProjectDetail } from '@/presentation/components/platform/project-detail'
import { platformProjectViews } from '../../../support/platform-project-views'

describe('프로젝트 상세', () => {
  it('결과 상태는 문구와 기호를 표시하고, 보관 상태는 저장을 막는다', async () => {
    const f = await platformProjectViews()
    const props = {
      project: f.project,
      scenarios: [f.scenario],
      canWrite: true,
      onCreateScenario: vi.fn(async () => undefined),
      onUpdate: vi.fn(async () => undefined),
      onArchive: vi.fn(async () => undefined),
      onRestore: vi.fn(async () => undefined),
      onFork: vi.fn(async () => undefined),
      onArchiveScenario: vi.fn(async () => undefined),
    }
    const view = render(<ProjectDetail {...props} />)
    expect(screen.getByText('✓ 완전')).toBeInTheDocument()
    expect(screen.getByText('승인 예산이 없다.')).toBeInTheDocument()
    view.rerender(<ProjectDetail {...props} project={{ ...f.project, status: 'archived' }} />)
    expect(
      screen.getByText('보관한 프로젝트다. 조회는 할 수 있지만, 저장할 수 없다.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '새 시나리오' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '보관 해제' })).toBeEnabled()
  })
  it('가격 변경 알림과 저장 비교 목록 링크를 표시한다(2C-3단계 3-6)', async () => {
    // Arrange
    const f = await platformProjectViews()

    // Act
    render(
      <ProjectDetail
        project={f.project}
        scenarios={[f.scenario]}
        canWrite
        onCreateScenario={vi.fn(async () => undefined)}
        onUpdate={vi.fn(async () => undefined)}
        onArchive={vi.fn(async () => undefined)}
        onRestore={vi.fn(async () => undefined)}
        onFork={vi.fn(async () => undefined)}
        onArchiveScenario={vi.fn(async () => undefined)}
        priceUpdates={{
          updates: { currentReleaseId: 'catalog-2026-10', items: [] },
          canWrite: true,
          onRefresh: vi.fn(),
          onSaveComparison: vi.fn(),
        }}
      />,
    )

    // Assert
    expect(screen.getByRole('heading', { name: '가격 변경 알림' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '저장 비교 보기' })).toHaveAttribute(
      'href',
      `/projects/${f.project.id}/comparisons`,
    )
  })
})
