import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type {
  ModelPerformanceSettings,
  ModelPerformanceV3ViewDto,
} from '@/application/dtos/model-performance-view'
import { readPinnedMetrTimeHorizons } from '@/infrastructure/reference-data/pinned-metr-time-horizon-reader'
import { modelPerformanceV3ViewOf } from '@/application/mappers/model-performance-v3'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { createDecisionDraft } from '@/application/scenario/decision-draft'
import { CompareModelPerformance } from '@/application/use-cases/compare-model-performance'
import { ApplyApiCandidate } from '@/application/use-cases/apply-api-candidate'
import { releaseWithPrices } from '../../../support/concrete-api'
import { syntheticCatalog } from '../../../support/catalog'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { ModelPerformanceScreen } from '@/presentation/components/model-performance-screen'
import type { ScatterChartLoader } from '@/presentation/components/model-scatter-chart'
import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'
import type { ModelsScreenState } from '@/presentation/view-models/models-screen-state'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'
import {
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { catalogRelease, FakeModelCatalogRepository } from '../../../support/catalog'
import { FakeModelPerformanceRepository } from '../../../support/model-performance'

function fakeChart() {
  const renders: ModelScatterSpec[] = []
  const loader: ScatterChartLoader = async () => ({
    mount: () => ({
      render: (spec) => {
        renders.push(spec)
      },
      resize: () => {},
      dispose: () => {},
    }),
  })
  return { loader, renders }
}

function setup(
  options: {
    readonly initialState?: Partial<ModelsScreenState>
    readonly loader?: ScatterChartLoader
    readonly currentSnapshotId?: () => Promise<string | null>
    readonly versionedReference?: ModelPerformanceV3ViewDto
  } = {},
) {
  const versionedReference = options.versionedReference
  const useCase = new CompareModelPerformance({
    referenceData: new FakeReferenceDataRepository(catalogRelease()),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(),
    candidates: new FakeSelfHostCandidateRepository(),
    catalogs: new FakeModelCatalogRepository(),
    performance: new FakeModelPerformanceRepository(),
  })
  const calls: ModelPerformanceSettings[] = []
  const states: ModelsScreenState[] = []
  const scenarios: ScenarioInput[] = []
  const chart = fakeChart()
  const utils = render(
    <ModelPerformanceScreen
      initialScenario={syntheticScenario()}
      services={{
        ...(versionedReference === undefined
          ? {}
          : {
              compareVersionedModelPerformance: async () => ({
                ok: true as const,
                value: versionedReference,
              }),
            }),
        ...(options.currentSnapshotId === undefined
          ? {}
          : { currentSnapshotId: options.currentSnapshotId }),
        compareModelPerformance: (input, settings) => {
          calls.push(settings)
          return useCase.execute(input, settings)
        },
      }}
      initialState={{ settings: { workloadId: 'analysis' }, ...options.initialState }}
      onStateChange={(state) => states.push(state)}
      chartLoader={options.loader ?? chart.loader}
      onScenarioChange={(scenario) => scenarios.push(scenario)}
      mixHrefFor={() => '/mix?s=applied'}
    />,
  )
  return { ...utils, calls, states, scenarios, chart, user: userEvent.setup() }
}

async function table() {
  return screen.findByRole('table', { name: '모델별 성능과 비용' })
}

function rowNames(element: HTMLElement): string[] {
  return within(element)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('rowheader')[0]?.textContent ?? '')
}

describe('ModelPerformanceScreen', () => {
  it('실제 고정 METR v3를 같은 화면에서 읽고 duration을 기존 성능·원가 점수나 적용으로 바꾸지 않습니다', async () => {
    const reference = modelPerformanceV3ViewOf(await readPinnedMetrTimeHorizons('TH1.1'))
    const f = setup({ versionedReference: reference })
    expect(await screen.findByRole('heading', { name: 'METR 외부 과제 참고' })).toBeVisible()
    expect(screen.queryByRole('table', { name: '모델별 성능과 비용' })).not.toBeInTheDocument()
    expect(f.chart.renders).toHaveLength(0)
    expect(f.scenarios).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /적용|후보에 추가/ })).not.toBeInTheDocument()
  })
  async function fixedEvidenceView() {
    const scenario = syntheticScenario()
    const compare = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await compare.execute(scenario, { workloadId: 'analysis' })
    if (!result.ok) throw new Error('합성 공개 비교 준비 실패')
    return {
      scenario,
      value: {
        ...result.value,
        source: {
          ...result.value.source,
          key: 'epoch',
          scope: { kind: 'public' as const },
          snapshotHash: 'a'.repeat(64),
        },
        points: result.value.points.map((point) => ({
          ...point,
          applicableOptions: point.applicableOptions.map((option) => ({
            ...option,
            modelId: point.modelId,
            priceRevisionId: 'registered-price',
          })),
        })),
      },
    }
  }
  it('선택 콜백이 없는 Main에는 새 검토 근거 버튼을 표시하지 않습니다', async () => {
    setup()
    await table()
    expect(screen.queryByRole('button', { name: /검토 근거 선택/ })).not.toBeInTheDocument()
  })
  it('모델·endpoint 읽기 선택은 고정 참조 한 번만 보내며 기존 적용은 호출하지 않습니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    const onEvidenceSelection = vi.fn<(selection: SupplyChainEvidenceSelection | null) => void>()
    const onScenarioChange = vi.fn()
    const adoptPerformance = vi.fn(async () => ({ ok: true as const, value: scenario }))
    const applyApiCandidate = vi.fn(async () => ({
      ok: true as const,
      value: { input: scenario, releaseChanged: false },
    }))
    render(
      <ModelPerformanceScreen
        initialScenario={scenario}
        services={{
          compareModelPerformance: async () => ({ ok: true, value }),
          adoptPerformance,
          applyApiCandidate,
        }}
        chartLoader={fakeChart().loader}
        onEvidenceSelection={onEvidenceSelection}
        onScenarioChange={onScenarioChange}
      />,
    )
    await userEvent.click(await screen.findByRole('button', { name: /Alpha.*검토 근거 선택/ }))
    expect(onEvidenceSelection).toHaveBeenCalledTimes(1)
    expect(onEvidenceSelection).toHaveBeenCalledWith({
      kind: 'model_endpoint',
      performance: {
        sourceKey: 'epoch',
        snapshotId: value.source.snapshotId,
        snapshotHash: 'a'.repeat(64),
      },
      catalog: {
        releaseId: value.price.releaseId,
        modelId: 'alpha',
        sourceOptionId: 'api-balanced',
        priceRevisionId: 'registered-price',
      },
    })
    expect(onScenarioChange).not.toHaveBeenCalled()
    expect(adoptPerformance).not.toHaveBeenCalled()
    expect(applyApiCandidate).not.toHaveBeenCalled()
  })
  it('고정 snapshot hash가 없으면 전달용 참조를 만들어 채우지 않습니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    render(
      <ModelPerformanceScreen
        initialScenario={scenario}
        services={{
          compareModelPerformance: async () => ({
            ok: true,
            value: { ...value, source: { ...value.source, snapshotHash: undefined } },
          }),
        }}
        chartLoader={fakeChart().loader}
        onEvidenceSelection={vi.fn()}
      />,
    )
    await table()
    expect(screen.queryByRole('button', { name: /검토 근거 선택/ })).not.toBeInTheDocument()
  })
  it('다른 출처를 읽는 동안 옛 선택을 해제하고 이전 버튼을 다시 전달하지 않습니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    const onEvidenceSelection = vi.fn<(selection: SupplyChainEvidenceSelection | null) => void>()
    const first = { compareModelPerformance: async () => ({ ok: true as const, value }) }
    const nextValue = {
      ...value,
      source: {
        ...value.source,
        key: 'artificial-analysis',
        snapshotId: 'aa-fixed',
        snapshotHash: 'b'.repeat(64),
      },
    }
    let complete!: (result: { ok: true; value: typeof nextValue }) => void
    const second = {
      compareModelPerformance: () =>
        new Promise<{ ok: true; value: typeof nextValue }>((resolve) => {
          complete = resolve
        }),
    }
    const props = {
      initialScenario: scenario,
      chartLoader: fakeChart().loader,
      onEvidenceSelection,
    }
    const ui = render(<ModelPerformanceScreen {...props} services={first} />)
    const old = await screen.findByRole('button', { name: /Alpha.*검토 근거 선택/ })
    await userEvent.click(old)
    ui.rerender(<ModelPerformanceScreen {...props} services={second} />)
    await waitFor(() => expect(onEvidenceSelection).toHaveBeenLastCalledWith(null))
    await userEvent.click(old)
    expect(onEvidenceSelection).toHaveBeenCalledTimes(2)
    await act(async () => complete({ ok: true, value: nextValue }))
    await userEvent.click(await screen.findByRole('button', { name: /Alpha.*검토 근거 선택/ }))
    expect(onEvidenceSelection).toHaveBeenCalledTimes(3)
    expect(onEvidenceSelection.mock.calls[2]?.[0]).toMatchObject({
      performance: { sourceKey: 'artificial-analysis', snapshotId: 'aa-fixed' },
    })
  })
  it('GPU를 선택한 업무에서 GPU 비교 링크에 하드웨어 ID를 API ID로 넘기지 않는다', async () => {
    const input = syntheticScenario()
    const compare = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await compare.execute(input, { workloadId: 'analysis' })
    if (!result.ok) throw new Error('비교 자료 준비 실패')
    const value = {
      ...result.value,
      candidates: result.value.candidates?.map((row) => ({
        ...row,
        benchmarkModelKey: 'alpha-bench',
      })),
    }
    const href = vi.fn(() => '/hardware')
    render(
      <ModelPerformanceScreen
        initialScenario={input}
        services={{ compareModelPerformance: async () => ({ ok: true, value }) }}
        chartLoader={fakeChart().loader}
        hardwareHrefFor={href}
      />,
    )
    await screen.findAllByRole('link', { name: 'GPU로 비교' })
    expect(href).toHaveBeenCalledWith({ workloadId: 'analysis', modelKey: 'alpha-bench' })
  })
  it('새 비교안으로 이동한 뒤 이전 개정으로 조합 링크를 만들지 않는다', async () => {
    const input = syntheticScenario()
    const compare = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await compare.execute(input, { workloadId: 'chat' })
    if (!result.ok) throw new Error('비교 자료 준비 실패')
    const value = {
      ...result.value,
      price: { ...result.value.price, releaseId: 'next-release' },
      points: result.value.points.map((row) => ({
        ...row,
        applicableOptions:
          row.modelId === 'alpha'
            ? [{ optionId: 'api-balanced', modelId: 'alpha', name: '구체 가격' }]
            : [],
      })),
    }
    const changed = { ...input, releaseId: 'next-release' }
    const onComparison = vi.fn(async () => {})
    const oldHref = vi.fn(() => '/mix?rev=old-revision')
    render(
      <ModelPerformanceScreen
        initialScenario={input}
        services={{
          compareModelPerformance: async () => ({ ok: true, value }),
          applyApiCandidate: async () => ({
            ok: true,
            value: { input: changed, releaseChanged: true },
          }),
        }}
        chartLoader={fakeChart().loader}
        onScenarioChange={vi.fn()}
        onComparisonChange={onComparison}
        mixHrefFor={oldHref}
      />,
    )
    await table()
    await userEvent.click(screen.getByRole('button', { name: '구체 가격 적용' }))
    await userEvent.click(await screen.findByRole('button', { name: '비교안 만들기' }))
    await waitFor(() => expect(onComparison).toHaveBeenCalledWith(changed))
    expect(oldHref).not.toHaveBeenCalled()
  })
  it('후보 추가는 입력을 바꾸지 않고 구체 공급 가격 적용과 기준 취소는 같은 검증 경로를 사용한다', async () => {
    const base = releaseWithPrices()
    const published = {
      ...base,
      options: base.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
      ),
    }
    const deps = {
      referenceData: new FakeReferenceDataRepository(published),
      hasher: new Sha256Hasher(),
    }
    const compare = new CompareModelPerformance({
      ...deps,
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const apply = new ApplyApiCandidate(deps)
    const applyRequest = vi.fn(
      (input: ScenarioInput, request: Parameters<ApplyApiCandidate['execute']>[1]) =>
        apply.execute(input, request),
    )
    const changed = vi.fn()
    const states: ModelsScreenState[] = []
    render(
      <ModelPerformanceScreen
        initialScenario={syntheticScenario()}
        initialState={{ settings: { workloadId: 'chat' } }}
        services={{
          compareModelPerformance: (input, settings) => compare.execute(input, settings),
          applyApiCandidate: applyRequest,
        }}
        chartLoader={fakeChart().loader}
        onScenarioChange={changed}
        onStateChange={(state) => states.push(state)}
      />,
    )
    const element = await table()
    const alpha = within(element).getByRole('rowheader', { name: 'Alpha' }).closest('tr')!
    await userEvent.click(within(alpha).getByRole('button', { name: '후보에 추가' }))
    expect(changed).not.toHaveBeenCalled()
    expect(states.at(-1)?.candidateIds).toEqual(['alpha'])
    await userEvent.click(
      within(alpha).getByRole('button', { name: 'Groq · native_api 기준으로 변경' }),
    )
    const confirm = await screen.findByRole('alertdialog', { name: '비교 기준 변경' })
    expect(confirm).toHaveTextContent('변경 전')
    await userEvent.click(within(confirm).getByRole('button', { name: '취소' }))
    expect(changed).not.toHaveBeenCalled()
    await userEvent.click(within(alpha).getByRole('button', { name: /Groq · native_api 적용/ }))
    await waitFor(() => expect(changed).toHaveBeenCalledOnce())
    const input = changed.mock.calls[0]![0] as ScenarioInput
    expect(input.selection.analysis).toBe(syntheticScenario().selection.analysis)
    expect(input.baselineSelection).toEqual(syntheticScenario().baselineSelection)
    expect(input.references?.vendorPriceSelections).toEqual([
      { optionId: input.selection.chat, priceRevisionId: 'groq-input' },
    ])
    expect(applyRequest).toHaveBeenCalledTimes(2)
  })
  it('현재 성능이 없으면 발행 목록 탐색을 유지하지만 명시적으로 연 없는 성능 ID는 대체하지 않는다', async () => {
    const catalog = new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
    })
    const services = {
      catalog: {
        listModelCatalog: (query: Parameters<ListModelCatalog['execute']>[0]) =>
          catalog.execute(query),
      },
      compareModelPerformance: async () => ({
        ok: false as const,
        error: {
          code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND' as const,
          message: '조회할 성능이 없다.',
          issues: [],
        },
      }),
    }
    const draft = createDecisionDraft('synthetic-release')
    const { unmount } = render(
      <ModelPerformanceScreen initialScenario={draft} services={services} />,
    )
    expect(
      await screen.findByText('현재 조회할 성능 자료가 없다. 발행 모델과 가격 목록을 확인한다.'),
    ).toBeVisible()
    expect(await screen.findByRole('button', { name: 'Delta' })).toBeVisible()
    unmount()
    render(
      <ModelPerformanceScreen
        initialScenario={draft}
        services={services}
        initialState={{ settings: { snapshotId: 'epoch-2026-01-01' } }}
      />,
    )
    expect(await screen.findByText('조회할 성능이 없다.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Delta' })).not.toBeInTheDocument()
  })
  it('모델 후보 표를 후보 영역으로 표시한다', async () => {
    // Arrange
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    render(
      <ModelPerformanceScreen
        initialScenario={createDecisionDraft('synthetic-release')}
        services={{
          compareModelPerformance: (draft, settings) => service.executeDraft(draft, settings),
        }}
        chartLoader={fakeChart().loader}
      />,
    )

    // Act
    const candidates = await screen.findByTestId('model-candidates')

    // Assert
    expect(candidates).toContainElement(await table())
    expect(candidates).toHaveAttribute('tabindex', '0')
    expect(candidates).toHaveAccessibleName('모델 비교 표 가로 스크롤')
  })
  it('수요 없는 빈 초안은 전체 후보와 독립적인 점수·가격을 보여 주고 계산 입력·적용 버튼을 만들지 않는다', async () => {
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    const chart = fakeChart()
    const loader = vi.fn(chart.loader)
    render(
      <ModelPerformanceScreen
        initialScenario={createDecisionDraft('synthetic-release')}
        services={{
          compareModelPerformance: (draft, settings) => service.executeDraft(draft, settings),
        }}
        chartLoader={loader}
      />,
    )
    const body = await table()
    expect(rowNames(body)).toEqual(['Beta', 'Gamma', 'Alpha', 'Delta'])
    const delta = within(body).getByRole('row', { name: /^Delta / })
    expect(delta).toHaveTextContent('성능 미확인')
    expect(delta).toHaveTextContent('가격 미확인')
    expect(delta).not.toHaveTextContent('$0.00')
    expect(screen.getByRole('link', { name: '업무·조건 입력' })).toBeVisible()
    expect(screen.queryByRole('button', { name: / 적용$/ })).not.toBeInTheDocument()
    expect(screen.getByText(/그래프 0개 · 그래프 제외 4개/)).toBeVisible()
    expect(screen.getByRole('region', { name: '그래프 표시 조건' })).toHaveTextContent(
      '업무의 요청당 입력·출력 토큰이 없어 혼합 단가를 계산할 수 없다.',
    )
    expect(screen.getByRole('link', { name: '업무 수요 입력' })).toHaveAttribute(
      'href',
      '/workloads',
    )
    expect(screen.queryByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' })).toBeNull()
    expect(loader).not.toHaveBeenCalled()
  })
  it('검색 결과가 없으면 빈 좌표축 대신 이유를 표시하고 검색 초기화 뒤 같은 그래프를 복원한다', async () => {
    const { user, calls, scenarios, chart } = setup()
    await table()
    await waitFor(() => expect(chart.renders.at(-1)?.points).toHaveLength(3))
    const count = calls.length
    await user.type(screen.getByRole('searchbox', { name: '모델 검색' }), '없는 모델')
    expect(screen.getByRole('region', { name: '그래프 표시 조건' })).toHaveTextContent(
      '검색·공개 조건에 맞는 모델이 없다.',
    )
    expect(screen.queryByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' })).toBeNull()
    expect(screen.getByRole('region', { name: '비교 결론' })).toHaveTextContent(
      '검색 전 후보 기준:',
    )
    await user.click(screen.getByRole('button', { name: '검색·공개 조건 초기화' }))
    await screen.findByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' })
    await waitFor(() => expect(chart.renders.at(-1)?.points).toHaveLength(3))
    expect(screen.queryByRole('region', { name: '그래프 표시 조건' })).toBeNull()
    expect(calls).toHaveLength(count)
    expect(scenarios).toEqual([])
  })
  it('로그 축에 놓을 양수 단가가 없으면 자료 부족 안내와 표 전환을 제공한다', async () => {
    const input = syntheticScenario()
    const compare = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await compare.execute(input, { workloadId: 'analysis' })
    if (!result.ok) throw new Error('비교 자료 준비 실패')
    const value = {
      ...result.value,
      points: result.value.points.map((point) => ({
        ...point,
        blendedPricePerMillion: { amount: '0', currency: 'USD' },
      })),
    }
    const loader = vi.fn(fakeChart().loader)
    render(
      <ModelPerformanceScreen
        initialScenario={input}
        services={{ compareModelPerformance: async () => ({ ok: true, value }) }}
        chartLoader={loader}
      />,
    )
    await table()
    expect(screen.getByRole('region', { name: '그래프 표시 조건' })).toHaveTextContent(
      '양수의 혼합 단가와 선택한 성능 지표를 함께 제공한 모델이 없다.',
    )
    expect(loader).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '표로 보기' }))
    expect(screen.getByRole('radio', { name: '표' })).toBeChecked()
    expect(screen.queryByRole('region', { name: '그래프 표시 조건' })).toBeNull()
    expect(await table()).toBeVisible()
  })
  it('검색·정렬은 다시 계산하거나 입력을 바꾸지 않고 필터 밖 현재 선택을 별도로 유지한다', async () => {
    const { user, calls, scenarios } = setup()
    await table()
    const count = calls.length
    await user.type(screen.getByRole('searchbox', { name: '모델 검색' }), 'Vendor Beta')
    expect(rowNames(await table())).toEqual(['Beta'])
    expect(screen.getByText(/현재 선택:.*Alpha, Omega 7B.*목록 밖/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: '혼합 단가(100만 토큰당) 기준으로 정렬' }))
    expect(calls).toHaveLength(count)
    expect(scenarios).toEqual([])
  })
  it('현재 성능이 철회돼 없으면 이전 표시를 유지하고 다른 성능으로 자동 변경하지 않는다', async () => {
    const { calls, scenarios } = setup({ currentSnapshotId: async () => null })
    await table()
    expect(
      await screen.findByText('현재 발행 성능이 없다. 화면은 이전에 조회한 자료를 표시한다.'),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: '새 성능 자료 조회' })).toBeNull()
    expect(calls).toHaveLength(1)
    expect(scenarios).toEqual([])
  })
  it('성능 변경은 알림과 명시적 조회로만 반영하고 가격·조합 입력을 자동 변경하지 않는다', async () => {
    const latest = vi.fn(async () => 'epoch-2026-10-01')
    const { user, calls, scenarios } = setup({ currentSnapshotId: latest })
    await table()
    const button = await screen.findByRole('button', { name: '새 성능 자료 조회' })
    expect(calls.some((row) => row.snapshotId === 'epoch-2026-10-01')).toBe(false)
    expect(scenarios).toEqual([])
    await user.click(button)
    await waitFor(() =>
      expect(calls.some((row) => row.snapshotId === 'epoch-2026-10-01')).toBe(true),
    )
    expect(scenarios).toEqual([])
  })
  it('비교 조건, 결론 문장, 지수 순서의 표, 그래프 설정을 표시한다', async () => {
    // Act
    const { chart } = setup()

    // Assert
    const body = await table()
    expect(rowNames(body)).toEqual(['Beta', 'Gamma', 'Alpha', 'Delta'])
    expect(screen.getByLabelText('기준 업무')).toHaveValue('analysis')
    expect(screen.getByLabelText('성능 지표')).toHaveValue('eci')
    expect(screen.getByText('요청 1건: 입력 2,000토큰, 출력 500토큰, 반복 배수 1')).toBeVisible()
    expect(
      screen.getByText(
        '기준 업무의 요구 등급 이상 모델 중 파레토 선의 모델은 2개이며, 혼합 단가가 가장 낮은 모델은 Alpha($0.14)다.',
      ),
    ).toBeVisible()
    await waitFor(() => expect(chart.renders.at(-1)?.points).toHaveLength(3))
  })

  it('지표나 공개 여부를 바꾸면 다시 계산하고, 화면 상태를 기록한다', async () => {
    // Arrange
    const { user, calls, states } = setup()
    await table()

    // Act
    await user.selectOptions(screen.getByLabelText('성능 지표'), 'gpqa_diamond')

    // Assert
    await waitFor(() =>
      expect(rowNames(screen.getByRole('table', { name: '모델별 성능과 비용' }))).toEqual([
        'Alpha',
        'Gamma',
        'Beta',
        'Delta',
      ]),
    )
    expect(calls.at(-1)).toEqual({
      workloadId: 'analysis',
      metric: 'gpqa_diamond',
      snapshotId: 'epoch-2026-09-30',
    })
    expect(states.at(-1)?.settings).toEqual({
      workloadId: 'analysis',
      metric: 'gpqa_diamond',
      snapshotId: 'epoch-2026-09-30',
    })
    expect(screen.getByText('성능 자료 없음 2개')).toBeVisible()
    expect(screen.getByText('Beta: 선택한 지표의 점수가 없다')).toBeInTheDocument()
  })

  it('표 머리글의 정렬 단추로 혼합 단가가 낮은 순서로 정렬한다', async () => {
    // Arrange
    const { user } = setup()
    await table()

    // Act
    await user.click(screen.getByRole('button', { name: '혼합 단가(100만 토큰당) 기준으로 정렬' }))

    // Assert
    expect(rowNames(await table())).toEqual(['Gamma', 'Alpha', 'Beta', 'Delta'])
    expect(screen.getByRole('columnheader', { name: '혼합 단가(100만 토큰당)' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
  })

  it('표 보기를 선택하면 그래프를 숨기고, 그래프를 불러오지 못해도 표를 사용할 수 있다', async () => {
    // Arrange
    const failing: ScatterChartLoader = () => Promise.reject(new Error('chunk'))
    const { user } = setup({ loader: failing })

    // Act and Assert
    expect(await screen.findByText(/그래프를 불러오지 못했다/)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: '표' }))
    expect(screen.queryByRole('img', { name: '모델별 혼합 단가와 성능 지표 산점도' })).toBeNull()
    expect(await table()).toBeVisible()
  })

  it('적용할 API 대안이 있는 모델은 업무에 대안을 선택한 시나리오를 전달하고, 조합 화면 링크를 표시한다', async () => {
    // Arrange
    const { user, scenarios } = setup()
    const body = await table()
    const alpha = within(body)
      .getAllByRole('row')
      .find((row) => row.textContent?.includes('Alpha'))

    // Act
    await user.click(within(alpha!).getByRole('button', { name: 'API api-balanced 적용' }))

    // Assert
    expect(scenarios.at(-1)?.selection).toEqual({
      chat: 'api-basic',
      analysis: 'api-balanced',
      agent: 'api-flagship',
    })
    expect(
      screen.getByText(
        '업무 analysis 업무에 API api-balanced를 적용했다. 업무별 조합 화면에서 비용을 다시 확인해야 한다.',
      ),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: '업무별 조합에서 확인' })).toHaveAttribute(
      'href',
      '/mix?s=applied',
    )
    const gamma = within(body)
      .getAllByRole('row')
      .find((row) => row.textContent?.includes('Gamma'))
    expect(gamma).toHaveTextContent('적용할 API 대안 없음')
  })

  it('등급 역전, 출처 표시 문구, 사용 허가 조건 링크, 제한 문구를 표시한다', async () => {
    // Act
    setup()
    await table()

    // Assert
    expect(screen.getByText('등급 역전 1쌍')).toBeVisible()
    expect(screen.getByText('Gamma(Basic) > Alpha(Balanced)')).toBeInTheDocument()
    expect(screen.getByText('성능 자료: Epoch AI, ‘Capabilities & benchmarking’.')).toBeVisible()
    expect(screen.getByRole('link', { name: '사용 허가 조건' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/',
    )
    expect(screen.getByText(/조직의 업무 품질과 다를 수 있다/)).toBeVisible()
  })
})
