import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  ScenarioStoreProvider,
  useScenarioStore,
  type ScenarioStoreServices,
} from '@/presentation/state/scenario-store'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { platformProjectViews } from '../../../support/platform-project-views'

function SavedScreen() {
  const store = useScenarioStore()
  return (
    <>
      <p>{store.state.status}</p>
      <p>{`저장 상태 ${store.dirty ? '변경 있음' : '저장됨'}`}</p>
      <p>{`초기화 ${store.resetKey}`}</p>
      <p>{store.state.status === 'ready' && store.state.draftRestored ? '변경 복원' : ''}</p>
      <button
        onClick={() => {
          if (store.state.status === 'ready')
            store.setScenario({
              ...store.state.scenario,
              periods: store.state.scenario.periods.map((row) => ({ ...row, employees: '151' })),
            })
        }}
      >
        입력 변경
      </button>
      <button
        onClick={() => {
          if (store.state.status === 'ready' && store.state.savedRevision)
            store.setScenario(store.state.savedRevision.input)
        }}
      >
        입력 되돌리기
      </button>
      <button
        onClick={() => {
          if (store.state.status === 'ready') store.restoreDraft(store.state.scenario)
        }}
      >
        보관한 변경 열기
      </button>
    </>
  )
}

describe('저장한 개정본의 화면 상태', () => {
  it('개정본은 rev 주소로 기록하고, 입력 변경을 보관하며, 되돌리면 저장됨이다', async () => {
    const f = await platformProjectViews()
    const writeRevision = vi.fn(),
      writeToUrl = vi.fn(),
      saveDraft = vi.fn(),
      clearDraft = vi.fn()
    const services: ScenarioStoreServices = {
      loadInitial: async () => ({
        status: 'ready',
        scenario: f.revision.input,
        savedRevision: f.revision,
      }),
      loadDefault: async () => ({ status: 'ready', scenario: f.revision.input }),
      writeToUrl,
      clearUrl: vi.fn(),
      writeRevisionToUrl: writeRevision,
      inputHash: (input) => revisionInputHash(input, new Sha256Hasher()),
      saveDraft,
      clearDraft,
    }
    render(
      <ScenarioStoreProvider services={services} locationKey="/">
        <SavedScreen />
      </ScenarioStoreProvider>,
    )
    await screen.findByText('ready')
    expect(screen.getByText('초기화 1')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '입력 변경' }))
    await screen.findByText('저장 상태 변경 있음')
    expect(saveDraft).toHaveBeenCalledWith(
      f.revision.id,
      expect.objectContaining({
        periods: expect.arrayContaining([expect.objectContaining({ employees: '151' })]),
      }),
    )
    expect(writeRevision).toHaveBeenCalledWith(f.revision.id, {})
    expect(writeToUrl).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '입력 되돌리기' }))
    await screen.findByText('저장 상태 저장됨')
    await waitFor(() => expect(clearDraft).toHaveBeenCalledWith(f.revision.id))
    await userEvent.click(screen.getByRole('button', { name: '보관한 변경 열기' }))
    expect(screen.getByText('초기화 2')).toBeInTheDocument()
  })

  it('새로 불러온 개정본은 탭의 변경 입력을 복원한다', async () => {
    const f = await platformProjectViews()
    const draft: ScenarioInput = {
      ...f.revision.input,
      periods: f.revision.input.periods.map((row) => ({ ...row, employees: '333' })),
    }
    const services: ScenarioStoreServices = {
      loadInitial: async () => ({
        status: 'ready',
        scenario: f.revision.input,
        savedRevision: f.revision,
      }),
      loadDefault: async () => ({ status: 'ready', scenario: f.revision.input }),
      writeToUrl: vi.fn(),
      clearUrl: vi.fn(),
      readDraft: () => draft,
      inputHash: (input) => revisionInputHash(input, new Sha256Hasher()),
    }
    render(
      <ScenarioStoreProvider services={services} locationKey="/">
        <SavedScreen />
      </ScenarioStoreProvider>,
    )
    await screen.findByText('변경 복원')
    await screen.findByText('저장 상태 변경 있음')
  })
})
