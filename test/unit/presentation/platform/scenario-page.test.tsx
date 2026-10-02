import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScenarioPage } from '@/presentation/components/platform/scenario-page'
import { platformProjectViews } from '../../../support/platform-project-views'

describe('시나리오 개정 이력', () => {
  it('같은 개정에 여러 실행이 있으면 각각 고정 보고서로 이동한다', async () => {
    const f = await platformProjectViews()
    const older = { ...f.revision.runs[0]!, id: 'older-run', calculationKey: '이전 계산' }
    render(
      <ScenarioPage
        project={f.project}
        scenario={f.scenario}
        revisions={[f.revision]}
        revision={{ ...f.revision, runs: [f.revision.runs[0]!, older] }}
        calculation={f.calculation}
        canWrite
        canApprove
        onSelectRevision={vi.fn()}
        onRename={vi.fn(async () => undefined)}
        onFork={vi.fn(async () => undefined)}
        onArchive={vi.fn(async () => undefined)}
        onRestore={vi.fn(async () => undefined)}
        onRecalculate={vi.fn(async () => undefined)}
      />,
    )
    await userEvent.click(screen.getByRole('tab', { name: '계산 기록' }))
    expect(screen.getByRole('link', { name: /이전 계산/ })).toHaveAttribute(
      'href',
      '/calculations/older-run/report',
    )
    expect(screen.getByRole('link', { name: '저장한 보고서 보기' })).toHaveAttribute(
      'href',
      `/calculations/${f.run.id}/report`,
    )
  })
  it('위아래 화살표와 Enter로 개정을 선택하고, 호출자가 주소에 선택을 반영할 수 있다', async () => {
    const f = await platformProjectViews()
    const select = vi.fn((id: string) => window.history.replaceState(null, '', `?revision=${id}`))
    const second = { ...f.revision, id: 'second', number: 2 }
    render(
      <ScenarioPage
        project={f.project}
        scenario={f.scenario}
        revisions={[second, f.revision]}
        revision={f.revision}
        calculation={f.calculation}
        canWrite
        canApprove
        onSelectRevision={select}
        onRename={vi.fn(async () => undefined)}
        onFork={vi.fn(async () => undefined)}
        onArchive={vi.fn(async () => undefined)}
        onRestore={vi.fn(async () => undefined)}
        onRecalculate={vi.fn(async () => undefined)}
      />,
    )
    screen.getByRole('button', { name: '개정 2 선택' }).focus()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(select).toHaveBeenCalledWith(f.revision.id)
    expect(new URLSearchParams(window.location.search).get('revision')).toBe(f.revision.id)
    window.history.replaceState(null, '', '/')
  })
  it('미산정 실행의 승인 버튼은 비활성화하고, 이유를 표시한다', async () => {
    const f = await platformProjectViews()
    render(
      <ScenarioPage
        project={f.project}
        scenario={f.scenario}
        revisions={[f.revision]}
        revision={f.revision}
        calculation={{ ...f.calculation, completeness: 'incomplete' }}
        canWrite
        canApprove
        onSelectRevision={vi.fn()}
        onRename={vi.fn(async () => undefined)}
        onFork={vi.fn(async () => undefined)}
        onArchive={vi.fn(async () => undefined)}
        onRestore={vi.fn(async () => undefined)}
        onRecalculate={vi.fn(async () => undefined)}
      />,
    )
    await userEvent.click(screen.getByRole('tab', { name: '계산 기록' }))
    expect(screen.getByRole('button', { name: '승인 예산으로 승인' })).toBeDisabled()
    expect(screen.getByText(/미산정 비용이 있어 승인할 수 없다/)).toBeInTheDocument()
  })
})
