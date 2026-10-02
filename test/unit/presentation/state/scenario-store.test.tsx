import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  ScenarioStoreProvider,
  useScenarioStore,
  type ScenarioLoadState,
  type ScenarioStoreServices,
} from '@/presentation/state/scenario-store'
import { syntheticScenario } from '../../../support/application'
import { createDecisionDraft } from '@/application/scenario/decision-draft'
import { createScenarioStoreServices } from '@/app/saved-scenario-services'
import { encodeShareState } from '@/app/app-services'

const ready = (scenario: ScenarioInput): ScenarioLoadState => ({ status: 'ready', scenario })

function DraftScreen() {
  const store = useScenarioStore()
  return (
    <>
      <p>
        {store.state.status}:{store.dirty ? '편집 중' : '초기'}
      </p>
      <button onClick={() => store.startNewReview('release')}>새 검토</button>
      <button
        onClick={() =>
          store.setDecisionDraft({ ...createDecisionDraft('release'), workloadSetId: 'set' })
        }
      >
        일부 입력
      </button>
      <button onClick={store.startWithDefault}>예시 보기</button>
    </>
  )
}

describe('새 검토의 초안 저장 상태', () => {
  it('저장 비교 응답을 기다리는 동안 바꾼 입력을 지연 응답으로 덮어쓰지 않는다', async () => {
    let finish: (() => void) | undefined
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    function DelayedComparison() {
      const store = useScenarioStore()
      if (store.state.status !== 'ready') return <p>불러오는 중</p>
      const origin = store.state.scenario
      return (
        <>
          <p>{origin.releaseId}</p>
          <button
            onClick={() => {
              void pending.then(() =>
                store.startComparison(
                  { ...origin, releaseId: 'late-comparison' },
                  undefined,
                  origin,
                ),
              )
            }}
          >
            저장 비교 요청
          </button>
          <button onClick={() => store.setScenario({ ...origin, releaseId: 'edited-input' })}>
            다른 입력 편집
          </button>
        </>
      )
    }
    render(
      <ScenarioStoreProvider services={fakeServices()} locationKey="/models">
        <DelayedComparison />
      </ScenarioStoreProvider>,
    )
    await screen.findByText('synthetic-release')
    await userEvent.click(screen.getByRole('button', { name: '저장 비교 요청' }))
    await userEvent.click(screen.getByRole('button', { name: '다른 입력 편집' }))
    finish!()
    await waitFor(() => expect(screen.getByText('edited-input')).toBeInTheDocument())
    expect(screen.queryByText('late-comparison')).not.toBeInTheDocument()
  })
  it.each(['ready', 'draft'] as const)(
    '서버 실행 없이 별도 로컬 비교를 열고 원래 입력을 복원한다: %s',
    async (kind) => {
      const original =
        kind === 'ready'
          ? ready(syntheticScenario())
          : { status: 'draft' as const, draft: createDecisionDraft('synthetic-release') }
      const services = fakeServices(original)
      function Comparison() {
        const store = useScenarioStore()
        if (store.state.status !== 'ready' && store.state.status !== 'draft')
          return <p>불러오는 중</p>
        const input = store.state.status === 'ready' ? store.state.scenario : store.state.draft
        return (
          <>
            <p>{input.releaseId}</p>
            <p>{store.comparisonSource === undefined ? '원본 문맥' : '별도 비교 문맥'}</p>
            <button onClick={() => store.startComparison({ ...input, releaseId: 'new-release' })}>
              비교 열기
            </button>
            <button onClick={store.restoreComparison}>비교 닫기</button>
          </>
        )
      }
      render(
        <ScenarioStoreProvider services={services} locationKey="/models">
          <Comparison />
        </ScenarioStoreProvider>,
      )
      await screen.findByText('synthetic-release')
      await userEvent.click(screen.getByRole('button', { name: '비교 열기' }))
      await screen.findByText('new-release')
      expect(screen.getByText('별도 비교 문맥')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '비교 닫기' }))
      await screen.findByText('synthetic-release')
      expect(screen.getByText('원본 문맥')).toBeInTheDocument()
      expect(services.loadDefault).not.toHaveBeenCalled()
    },
  )
  it('빈 초안에서 시작하고 일부 입력을 ready 입력이나 주소의 시나리오로 저장하지 않는다', async () => {
    const services = fakeServices({ status: 'draft', draft: createDecisionDraft('release') })
    render(
      <ScenarioStoreProvider services={services} locationKey="/workloads">
        <DraftScreen />
      </ScenarioStoreProvider>,
    )
    await screen.findByText('draft:초기')
    await userEvent.click(screen.getByRole('button', { name: '일부 입력' }))
    await screen.findByText('draft:편집 중')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    expect(services.loadDefault).not.toHaveBeenCalled()
    expect(services.writeToUrl).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '새 검토' }))
    await screen.findByText('draft:초기')
    expect(services.loadDefault).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '예시 보기' }))
    await screen.findByText('ready:초기')
    expect(services.loadDefault).toHaveBeenCalledOnce()
  })
})

function fakeServices(initial: ScenarioLoadState = ready(syntheticScenario())) {
  return {
    loadInitial: vi.fn(async () => initial),
    loadDefault: vi.fn(async () => ready(syntheticScenario({ pricingCondition: 'on_demand' }))),
    writeToUrl: vi.fn(),
    clearUrl: vi.fn(),
  } satisfies ScenarioStoreServices
}

/** 저장소를 사용하는 화면 역할의 컴포넌트다. 첫 기간 직원 수, 단가 조건, 보기 방식을 표시한다. */
function Screen({ name }: { readonly name: string }) {
  const store = useScenarioStore()
  const { state } = store
  const text =
    state.status === 'ready'
      ? `${name}: 직원 ${state.scenario.periods[0]?.employees}, 단가 ${state.scenario.pricingCondition}, 보기 ${state.viewMode ?? '없음'}`
      : `${name}: ${state.status}`
  const changeEmployees = () => {
    if (state.status !== 'ready') return
    const [first, ...rest] = state.scenario.periods
    if (first === undefined) return
    store.setScenario({ ...state.scenario, periods: [{ ...first, employees: '1500' }, ...rest] })
  }
  return (
    <section aria-label={name}>
      <p>{text}</p>
      <button type="button" onClick={changeEmployees}>
        직원 수 변경
      </button>
      <button
        type="button"
        onClick={() => state.status === 'ready' && store.setScenario(state.scenario)}
      >
        같은 시나리오 설정
      </button>
      <button
        type="button"
        onClick={() =>
          state.status === 'ready' &&
          store.setScenario(
            Object.fromEntries(Object.entries(state.scenario).reverse()) as ScenarioInput,
          )
        }
      >
        내용이 같은 새 시나리오 설정
      </button>
      <button type="button" onClick={() => store.setView({ viewMode: 'presentation' })}>
        보기 변경
      </button>
      <button type="button" onClick={store.startWithDefault}>
        기본 시나리오로 시작
      </button>
    </section>
  )
}

/** 오류 상태의 오류 코드와 사유다. */
function ErrorText() {
  const { state } = useScenarioStore()
  return state.status === 'error' ? <p>{`${state.error.code}: ${state.error.message}`}</p> : null
}

/** 현재 시나리오를 transform으로 바꿔 설정하는 버튼이다. */
function Setter({ transform }: { readonly transform: (scenario: ScenarioInput) => ScenarioInput }) {
  const store = useScenarioStore()
  const { state } = store
  return (
    <button
      type="button"
      onClick={() => state.status === 'ready' && store.setScenario(transform(state.scenario))}
    >
      변형 설정
    </button>
  )
}

/** 저장한 시나리오를 불러오는 버튼과 불러온 횟수다. */
function Loader({ scenario }: { readonly scenario: ScenarioInput }) {
  const store = useScenarioStore()
  return (
    <>
      <p>{`불러온 횟수 ${store.resetKey}`}</p>
      <button type="button" onClick={() => store.replaceScenario(scenario)}>
        불러오기
      </button>
    </>
  )
}

const reversedEntries = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).reverse()) as T

function provider(services: ScenarioStoreServices, locationKey: string, children: ReactNode) {
  return (
    <ScenarioStoreProvider services={services} locationKey={locationKey}>
      {children}
    </ScenarioStoreProvider>
  )
}

describe('ScenarioStoreProvider', () => {
  it('위치 관찰 전에 도착한 새 rev 주소는 이전 화면의 늦은 보기 기록으로 덮어쓰지 않는다', async () => {
    const { platformProjectViews } = await import('../../../support/platform-project-views')
    const f = await platformProjectViews()
    const first = syntheticScenario()
    window.history.replaceState(null, '', `/models?s=${encodeShareState(first)}`)
    const request = vi.fn(async () => f.revision)
    const services = createScenarioStoreServices(true, { request } as Parameters<
      typeof createScenarioStoreServices
    >[1])
    const { rerender } = render(provider(services, 'first', <Screen name="도착" />))
    await screen.findByText('도착: 직원 1000, 단가 reserved_1_year, 보기 없음')
    window.history.replaceState(null, '', `/?rev=${f.revision.id}`)
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))
    expect(new URLSearchParams(window.location.search).get('rev')).toBe(f.revision.id)
    expect(new URLSearchParams(window.location.search).has('s')).toBe(false)
    rerender(provider(services, 'arrived', <Screen name="도착" />))
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(`/api/scenario-revisions/${f.revision.id}`),
    )
  })
  it('느린 이전 주소의 응답은 먼저 복원한 새 주소를 덮어쓰지 않는다', async () => {
    let finish!: (state: ScenarioLoadState) => void
    const delayed = new Promise<ScenarioLoadState>((resolve) => {
      finish = resolve
    })
    let key = 'first'
    const second = syntheticScenario({ pricingCondition: 'on_demand' })
    const services: ScenarioStoreServices = {
      ...fakeServices(),
      loadInitial: vi.fn().mockReturnValueOnce(delayed).mockResolvedValue(ready(second)),
      readLocation: () => ({ inputKey: key, view: {}, readOnly: false }),
    }
    const { rerender } = render(provider(services, 'first', <Screen name="도착" />))
    key = 'second'
    rerender(provider(services, 'second', <Screen name="도착" />))
    await screen.findByText('도착: 직원 1000, 단가 on_demand, 보기 없음')
    finish(ready(syntheticScenario()))
    await waitFor(() =>
      expect(screen.getByText('도착: 직원 1000, 단가 on_demand, 보기 없음')).toBeInTheDocument(),
    )
  })
  it('보기 상태만 바뀌는 공유 주소 이동은 s의 보기 방식을 유지한다', async () => {
    const input = syntheticScenario(),
      encoded = encodeShareState(input, { viewMode: 'presentation' })
    window.history.replaceState(null, '', `/models?s=${encoded}`)
    const services = createScenarioStoreServices(false)
    const { rerender } = render(provider(services, 'first', <Screen name="모델" />))
    await screen.findByText('모델: 직원 1000, 단가 reserved_1_year, 보기 presentation')
    window.history.replaceState(null, '', `/models?s=${encoded}&mp=view`)
    rerender(provider(services, 'view-only', <Screen name="모델" />))
    await waitFor(() =>
      expect(
        screen.getByText('모델: 직원 1000, 단가 reserved_1_year, 보기 presentation'),
      ).toBeInTheDocument(),
    )
  })
  it('같은 경로의 도착 s 입력을 먼저 복원하고 뒤로 가기의 보기 조건은 입력과 분리한다', async () => {
    const first = syntheticScenario(),
      second = syntheticScenario({ pricingCondition: 'on_demand' })
    window.history.replaceState(null, '', `/models?s=${encodeShareState(first)}`)
    const services = createScenarioStoreServices(false)
    const { rerender } = render(provider(services, 'first', <Screen name="모델" />))
    await screen.findByText('모델: 직원 1000, 단가 reserved_1_year, 보기 없음')
    window.history.replaceState(null, '', `/models?s=${encodeShareState(second)}&mp=second`)
    rerender(provider(services, 'second', <Screen name="모델" />))
    await screen.findByText('모델: 직원 1000, 단가 on_demand, 보기 없음')
    expect(new URLSearchParams(window.location.search).get('mp')).toBe('second')
    window.history.replaceState(null, '', `/models?s=${encodeShareState(second)}&mp=first&hw=first`)
    rerender(provider(services, 'view-only', <Screen name="모델" />))
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('mp')).toBe('first'))
    expect(screen.getByText('모델: 직원 1000, 단가 on_demand, 보기 없음')).toBeInTheDocument()
    window.history.replaceState(null, '', '/models?s=broken')
    rerender(provider(services, 'broken', <Screen name="모델" />))
    await screen.findByText('모델: error')
    expect(new URLSearchParams(window.location.search).get('s')).toBe('broken')
  })
  it('다른 저장 개정의 도착 주소를 열고 그 개정에 속한 변경만 복원하며 고정 실행은 탭 입력을 유지한다', async () => {
    const { platformProjectViews } = await import('../../../support/platform-project-views')
    const f = await platformProjectViews(),
      second = { ...f.revision, id: 'second-revision' }
    const secondDraft = {
      ...second.input,
      periods: second.input.periods.map((row) => ({ ...row, employees: '333' })),
    }
    const request = vi.fn(async (path: string) => (path.endsWith(second.id) ? second : f.revision))
    window.history.replaceState(null, '', `/models?rev=${f.revision.id}`)
    const services = createScenarioStoreServices(true, { request } as Parameters<
      typeof createScenarioStoreServices
    >[1])
    services.saveDraft?.(second.id, secondDraft)
    const { rerender } = render(provider(services, 'first', <Screen name="모델" />))
    await screen.findByText(new RegExp('모델: 직원'))
    window.history.replaceState(null, '', `/models?rev=${second.id}&viewMode=review`)
    rerender(provider(services, 'second', <Screen name="모델" />))
    await screen.findByText('모델: 직원 333, 단가 reserved_1_year, 보기 review')
    expect(new URLSearchParams(window.location.search).get('rev')).toBe(second.id)
    window.history.replaceState(null, '', '/runs/fixed?s=broken')
    rerender(provider(services, 'fixed', <Screen name="모델" />))
    expect(
      screen.getByText('모델: 직원 333, 단가 reserved_1_year, 보기 review'),
    ).toBeInTheDocument()
    expect(new URLSearchParams(window.location.search).get('s')).toBe('broken')
  })
  it('주소의 시나리오를 한 번 복원하고, 화면을 옮겨도 다시 복원하지 않는다', async () => {
    // Arrange
    const services = fakeServices()
    const { rerender } = render(provider(services, '/', <Screen key="summary" name="요약" />))
    expect(
      await screen.findByText('요약: 직원 1000, 단가 reserved_1_year, 보기 없음'),
    ).toBeInTheDocument()

    // Act
    rerender(provider(services, '/mix', <Screen key="mix" name="조합" />))

    // Assert
    expect(screen.getByText('조합: 직원 1000, 단가 reserved_1_year, 보기 없음')).toBeInTheDocument()
    expect(services.loadInitial).toHaveBeenCalledOnce()
    expect(services.loadDefault).not.toHaveBeenCalled()
  })

  it('시나리오를 바꾸면 주소에 기록하고, 화면을 옮겨도 바꾼 시나리오를 유지한다', async () => {
    // Arrange
    const services = fakeServices()
    const { rerender } = render(provider(services, '/mix', <Screen key="mix" name="조합" />))
    await screen.findByText(/^조합: 직원 1000/)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '직원 수 변경' }))
    rerender(provider(services, '/mix', <Screen key="summary" name="요약" />))

    // Assert
    expect(screen.getByText('요약: 직원 1500, 단가 reserved_1_year, 보기 없음')).toBeInTheDocument()
    expect(services.writeToUrl).toHaveBeenCalledOnce()
    expect(services.writeToUrl).toHaveBeenCalledWith(
      {
        ...syntheticScenario(),
        periods: [
          { periodId: 'Y1', employees: '1500' },
          { periodId: 'Y2', employees: '2000' },
        ],
      },
      {},
    )
  })

  it('보기 방식과 결정 질문을 바꾸면 시나리오와 함께 주소에 기록한다', async () => {
    // Arrange
    const services = fakeServices()
    render(provider(services, '/', <Screen name="요약" />))
    await screen.findByText(/^요약: 직원 1000/)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))

    // Assert
    expect(
      screen.getByText('요약: 직원 1000, 단가 reserved_1_year, 보기 presentation'),
    ).toBeInTheDocument()
    expect(services.writeToUrl).toHaveBeenCalledWith(syntheticScenario(), {
      viewMode: 'presentation',
    })
  })

  it('같은 시나리오와 같은 보기 상태를 다시 설정하면 주소를 다시 기록하지 않는다', async () => {
    // Arrange
    const services = fakeServices()
    render(provider(services, '/', <Screen name="요약" />))
    await screen.findByText(/^요약: 직원 1000/)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '같은 시나리오 설정' }))
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))

    // Assert
    expect(services.writeToUrl).toHaveBeenCalledOnce()
  })

  it('내용이 같은 새 시나리오 객체를 설정하면 주소를 다시 기록하지 않는다', async () => {
    // Arrange: 화면이 문맥 막대의 변경을 받아 같은 내용의 시나리오를 다시 만드는 경우다.
    const services = fakeServices()
    render(provider(services, '/', <Screen name="요약" />))
    await screen.findByText(/^요약: 직원 1000/)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '내용이 같은 새 시나리오 설정' }))

    // Assert
    expect(services.writeToUrl).not.toHaveBeenCalled()
  })

  it.each<[string, (scenario: ScenarioInput) => ScenarioInput, number]>([
    ['값이 undefined인 속성 추가', (scenario) => ({ ...scenario, budget: undefined }), 0],
    [
      '중첩 객체의 속성 순서 변경',
      (scenario) => ({ ...scenario, selection: reversedEntries(scenario.selection) }),
      0,
    ],
    [
      '요구 품질 등급을 설정하지 않음(null)으로 변경',
      (scenario) => ({
        ...scenario,
        workloads: scenario.workloads.map((workload, index) =>
          index === 0 ? { ...workload, requiredTier: null } : workload,
        ),
      }),
      1,
    ],
    [
      '업무 배열 순서 변경',
      (scenario) => ({ ...scenario, workloads: scenario.workloads.toReversed() }),
      1,
    ],
  ])('시나리오의 내용이 같을 때만 주소 기록을 건너뛴다: %s', async (_label, transform, writes) => {
    // Arrange
    const services = fakeServices()
    render(
      provider(
        services,
        '/',
        <>
          <Screen name="요약" />
          <Setter transform={transform} />
        </>,
      ),
    )
    await screen.findByText(/^요약: 직원 1000/)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '변형 설정' }))

    // Assert
    expect(services.writeToUrl).toHaveBeenCalledTimes(writes)
  })

  it('화면 위치가 바뀌면 현재 시나리오와 보기 상태를 주소에 다시 기록한다', async () => {
    // Arrange
    const services = fakeServices()
    const { rerender } = render(provider(services, '/', <Screen name="요약" />))
    await screen.findByText(/^요약: 직원 1000/)
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))

    // Act
    rerender(provider(services, '/crossover', <Screen name="요약" />))

    // Assert
    await waitFor(() => expect(services.writeToUrl).toHaveBeenCalledTimes(2))
    expect(services.writeToUrl).toHaveBeenLastCalledWith(syntheticScenario(), {
      viewMode: 'presentation',
    })
  })

  it('시나리오를 불러오는 중에는 화면 위치가 바뀌어도 주소를 기록하지 않는다', async () => {
    // Arrange
    const services = {
      ...fakeServices(),
      loadInitial: vi.fn(() => new Promise<ScenarioLoadState>(() => {})),
    }
    const { rerender } = render(provider(services, '/', <Screen name="요약" />))

    // Act
    rerender(provider(services, '/mix', <Screen name="요약" />))

    // Assert
    expect(screen.getByText('요약: loading')).toBeInTheDocument()
    expect(services.writeToUrl).not.toHaveBeenCalled()
  })

  it('손상된 주소 상태는 기본값으로 바꾸지 않고 오류 상태로 알린다', async () => {
    // Arrange
    const services = fakeServices({
      status: 'error',
      error: { code: 'SHARE_STATE_INVALID', message: '해석할 수 없다', issues: [] },
    })

    // Act
    render(provider(services, '/', <Screen name="요약" />))

    // Assert
    expect(await screen.findByText('요약: error')).toBeInTheDocument()
    expect(services.loadDefault).not.toHaveBeenCalled()
    expect(services.writeToUrl).not.toHaveBeenCalled()
    expect(services.clearUrl).not.toHaveBeenCalled()
  })

  it('시나리오를 불러오는 함수가 예외를 던지면 불러오는 중 상태에 남지 않고 새로 고침 안내와 함께 오류 상태로 알린다', async () => {
    // Arrange
    const services = {
      ...fakeServices(),
      loadInitial: vi.fn(() => Promise.reject(new Error('결함'))),
      loadDefault: vi.fn(() => Promise.reject(new Error('결함'))),
    } satisfies ScenarioStoreServices
    render(
      provider(
        services,
        '/',
        <>
          <Screen name="요약" />
          <ErrorText />
        </>,
      ),
    )

    // Assert
    expect(await screen.findByText('요약: error')).toBeInTheDocument()
    expect(
      screen.getByText(
        'UNEXPECTED_ERROR: 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toBeInTheDocument()

    // Act: 기본 시나리오로 시작해도 예외를 던진다.
    await userEvent.click(screen.getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(await screen.findByText('요약: error')).toBeInTheDocument()
    expect(services.loadDefault).toHaveBeenCalledOnce()
  })

  it('기본 시나리오로 시작하면 주소의 시나리오를 지우고 기본 시나리오를 불러온다', async () => {
    // Arrange
    const services = fakeServices({
      status: 'error',
      error: { code: 'SHARE_STATE_VERSION_MISMATCH', message: '버전이 다르다', issues: [] },
    })
    render(provider(services, '/', <Screen name="요약" />))
    await screen.findByText('요약: error')

    // Act
    await userEvent.click(screen.getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(
      await screen.findByText('요약: 직원 1000, 단가 on_demand, 보기 없음'),
    ).toBeInTheDocument()
    expect(services.clearUrl).toHaveBeenCalledOnce()
    expect(services.loadDefault).toHaveBeenCalledOnce()
  })

  it('저장한 시나리오를 불러오면 현재 시나리오를 바꾸고 주소에 기록하며, 화면이 입력 상태를 새로 시작하도록 불러온 횟수를 올린다', async () => {
    // Arrange
    const services = fakeServices()
    const loaded = syntheticScenario({ pricingCondition: 'reserved_1_month' })
    render(
      provider(
        services,
        '/',
        <>
          <Screen name="요약" />
          <Loader scenario={loaded} />
        </>,
      ),
    )
    await screen.findByText('요약: 직원 1000, 단가 reserved_1_year, 보기 없음')
    expect(screen.getByText('불러온 횟수 0')).toBeInTheDocument()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await screen.findByText('요약: 직원 1000, 단가 reserved_1_month, 보기 없음'),
    ).toBeInTheDocument()
    expect(screen.getByText('불러온 횟수 1')).toBeInTheDocument()
    expect(services.writeToUrl).toHaveBeenLastCalledWith(loaded, {})
  })

  it('저장한 시나리오를 불러와도 보기 방식과 질문 유형은 유지하고 주소에 함께 기록한다', async () => {
    // Arrange
    const services = fakeServices()
    const loaded = syntheticScenario({ pricingCondition: 'reserved_1_month' })
    render(
      provider(
        services,
        '/',
        <>
          <Screen name="요약" />
          <Loader scenario={loaded} />
        </>,
      ),
    )
    await screen.findByText('요약: 직원 1000, 단가 reserved_1_year, 보기 없음')
    await userEvent.click(screen.getByRole('button', { name: '보기 변경' }))

    // Act
    await userEvent.click(screen.getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await screen.findByText('요약: 직원 1000, 단가 reserved_1_month, 보기 presentation'),
    ).toBeInTheDocument()
    expect(services.writeToUrl).toHaveBeenLastCalledWith(loaded, { viewMode: 'presentation' })
  })

  it('주소 상태가 손상된 오류 상태에서도 저장한 시나리오를 불러와 계산을 시작할 수 있다', async () => {
    // Arrange
    const services = fakeServices({
      status: 'error',
      error: { code: 'SHARE_STATE_INVALID', message: '손상되었다', issues: [] },
    })
    render(
      provider(
        services,
        '/',
        <>
          <Screen name="요약" />
          <Loader scenario={syntheticScenario()} />
        </>,
      ),
    )
    await screen.findByText('요약: error')

    // Act
    await userEvent.click(screen.getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await screen.findByText('요약: 직원 1000, 단가 reserved_1_year, 보기 없음'),
    ).toBeInTheDocument()
  })

  it('저장소 밖에서 사용하면 오류를 알린다', () => {
    // Arrange
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})

    // Act
    const act = () => render(<Screen name="요약" />)

    // Assert
    expect(act).toThrow('ScenarioStoreProvider')
    quiet.mockRestore()
  })
})
