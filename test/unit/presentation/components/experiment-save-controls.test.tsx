import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExperimentSaveControls } from '@/app/experiment-save-controls'
import {
  ScenarioStoreProvider,
  useScenarioStore,
  type ScenarioStoreServices,
} from '@/presentation/state/scenario-store'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { valueOrThrow } from '@/application/errors'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { platformProjectViews } from '../../../support/platform-project-views'
import { FakeReferenceDataRepository } from '../../../support/application'

const hooks = vi.hoisted(() => {
  const request = vi.fn()
  return { request, api: { request }, push: vi.fn(), ownerId: 'owner', organizationId: '' }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: hooks.push }) }))
vi.mock('@/app/use-platform-organization', () => ({
  usePlatformOrganization: () => ({
    api: hooks.api,
    me: {
      user: { id: hooks.ownerId },
      organizations: [{ id: hooks.organizationId, permissions: ['scenario.write'] }],
    },
  }),
}))

function StateProbe() {
  const store = useScenarioStore()
  return (
    <output data-testid="revision">
      {store.state.status === 'ready' ? store.state.savedRevision?.id : store.state.status}
    </output>
  )
}
async function fixture() {
  const views = await platformProjectViews()
  hooks.organizationId = views.project.organizationId
  const original = views.revision.input
  const input = {
    ...original,
    periods: original.periods.map((row) => ({
      ...row,
      employees: String(Number(row.employees) * 2),
    })),
    experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
  }
  const deps = { referenceData: new FakeReferenceDataRepository(), hasher: new Sha256Hasher() }
  const view = valueOrThrow(
    await new RunOptimizationExperiments(deps).execute(input, { adoption: true }),
  )
  if (view.adoption === undefined) throw new Error('채택 근거가 없다')
  const applied = valueOrThrow(
    await new AdoptImprovements(deps).execute(input, { mode: 'adopt', ...view.adoption }),
  )
  const savedRevision = {
    ...views.revision,
    id: '00000000-0000-4000-8000-000000009002',
    number: 2,
    input,
  }
  const adopted = {
    ...views,
    scenario: { ...views.scenario, id: 'comparison-scenario' },
    revision: {
      ...savedRevision,
      id: 'adopted-revision',
      scenarioId: 'comparison-scenario',
      number: 1,
      input: applied,
    },
  }
  const services: ScenarioStoreServices = {
    loadInitial: async () => ({ status: 'ready', scenario: input, savedRevision: views.revision }),
    loadDefault: async () => ({ status: 'ready', scenario: original }),
    writeToUrl: vi.fn(),
    clearUrl: vi.fn(),
  }
  const tree = () => (
    <ScenarioStoreProvider services={services} locationKey="/experiments">
      <StateProbe />
      <ExperimentSaveControls preview={{ input, view }} />
    </ScenarioStoreProvider>
  )
  return { views, input, view, savedRevision, adopted, tree, user: userEvent.setup() }
}
beforeEach(() => {
  hooks.request.mockReset()
  hooks.push.mockReset()
  hooks.ownerId = 'owner'
})

describe('저장 후 명시 채택의 화면 흐름', () => {
  it('첫 개정 저장만 성공하면 그 개정을 유지하고 같은 키로 채택만 재시도한다', async () => {
    const f = await fixture()
    let attempts = 0
    hooks.request.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/projects/')) return f.views.project
      if (path.endsWith('/revisions')) return { ...f.views, revision: f.savedRevision }
      if (++attempts === 1)
        throw new PlatformApiError(422, {
          code: 'INVALID_SCENARIO',
          message: '채택 조건을 다시 확인한다.',
        })
      return f.adopted
    })
    render(f.tree())
    const open = await screen.findByRole('button', { name: '수정 내용 저장 후 개선안 채택' })
    await waitFor(() => expect(open).toBeEnabled())
    await f.user.click(open)
    const dialog = screen.getByRole('dialog', { name: '개선안 채택' })
    await f.user.click(within(dialog).getByRole('button', { name: '개선안 채택' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('채택 조건을 다시 확인한다.')
    expect(screen.getByTestId('revision')).toHaveTextContent(f.savedRevision.id)
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '개선안 채택' })).toBeEnabled(),
    )
    await f.user.click(within(dialog).getByRole('button', { name: '개선안 채택' }))
    await waitFor(() => expect(hooks.push).toHaveBeenCalledOnce())
    const writes = hooks.request.mock.calls.filter(
      ([path]) => path === '/api/optimization-experiments',
    )
    expect(hooks.request.mock.calls.filter(([path]) => path.endsWith('/revisions'))).toHaveLength(1)
    expect(writes).toHaveLength(2)
    expect(writes[0]![1].body).toMatchObject({
      mode: 'adopt',
      baseRevisionId: f.savedRevision.id,
      expectedInputHash: f.view.adoption!.inputHash,
      expectedPreviewHash: f.view.adoption!.previewHash,
    })
    expect(writes[1]![1].idempotencyKey).toBe(writes[0]![1].idempotencyKey)
    expect(screen.getByTestId('revision')).toHaveTextContent('adopted-revision')
  })

  it('첫 저장을 기다리는 동안 계정이 바뀌면 응답을 적용하거나 다음 채택 요청을 보내지 않는다', async () => {
    const f = await fixture()
    let finish: (value: unknown) => void = () => {
      throw new Error('저장 요청이 없다')
    }
    hooks.request.mockImplementation((path: string) =>
      path.startsWith('/api/projects/')
        ? Promise.resolve(f.views.project)
        : new Promise((resolve) => {
            finish = resolve
          }),
    )
    const rendered = render(f.tree())
    const open = await screen.findByRole('button', { name: '수정 내용 저장 후 개선안 채택' })
    await waitFor(() => expect(open).toBeEnabled())
    await f.user.click(open)
    await f.user.click(
      within(screen.getByRole('dialog', { name: '개선안 채택' })).getByRole('button', {
        name: '개선안 채택',
      }),
    )
    hooks.ownerId = 'another-owner'
    rendered.rerender(f.tree())
    await act(async () => {
      finish({ ...f.views, revision: f.savedRevision })
    })
    expect(
      hooks.request.mock.calls.some(([path]) => path === '/api/optimization-experiments'),
    ).toBe(false)
    expect(hooks.push).not.toHaveBeenCalled()
    expect(screen.getByTestId('revision')).toHaveTextContent(f.views.revision.id)
  })
})
