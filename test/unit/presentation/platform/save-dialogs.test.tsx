import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SaveDialog, ConflictDialog } from '@/presentation/components/platform/save-dialogs'
import { ScenarioContext } from '@/presentation/components/platform/scenario-context'
import { platformProjectViews } from '../../../support/platform-project-views'
describe('서버 저장 창과 작업 문맥', () => {
  it('새 개정 저장 창은 바뀐 입력을 표시하고, 메모와 가정을 전달한다', async () => {
    const f = await platformProjectViews(),
      save = vi.fn(async () => undefined)
    render(
      <SaveDialog
        mode="revision"
        projects={[f.project]}
        revision={f.revision}
        changes={[{ path: 'periods.0.employees', before: '100', after: '200' }]}
        onClose={vi.fn()}
        onSave={save}
      />,
    )
    expect(screen.getByText(/직원 수/)).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: '개정 메모' }), '수요 변경')
    await userEvent.click(screen.getByRole('button', { name: /^저장$/ }))
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        note: '수요 변경',
        assumptions: { owner: '', memo: '', openItems: [] },
      }),
    )
  })
  it('충돌 창은 최신 개정, 새 시나리오 저장, 취소의 선택 3개를 제공한다', async () => {
    const latest = vi.fn(),
      copy = vi.fn(),
      close = vi.fn()
    render(
      <ConflictDialog
        latest={{
          latestRevisionId: 'revision-two',
          latestRevisionNumber: 2,
          savedBy: { id: 'writer', displayName: '다른 편집자' },
          savedAt: '2026-09-28T00:00:00Z',
        }}
        onLatest={latest}
        onCopy={copy}
        onClose={close}
      />,
    )
    expect(screen.getByText(/다른 편집자/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '최신 개정본 열기' }))
    expect(latest).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: '내 변경을 새 시나리오로 저장' }))
    expect(copy).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(close).toHaveBeenCalledOnce()
  })
  it('저장한 실행과 화면 계산 키가 다르면, 차이를 표시하며, 변경 없음과 엔진 차이를 알린다', async () => {
    const f = await platformProjectViews()
    render(
      <ScenarioContext
        revision={f.revision}
        dirty
        canWrite
        saving={false}
        failed={false}
        clientKey="different"
        clientEngine="new"
        notice="바뀐 입력이 없어 새 개정본을 만들지 않았다."
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByText('저장하지 않은 변경 있음')).toBeInTheDocument()
    expect(screen.getByText('저장 기록과 다름')).toBeInTheDocument()
    expect(screen.getByText(/바뀐 입력이 없어/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '새 개정본 저장' })).toBeEnabled()
  })
})
