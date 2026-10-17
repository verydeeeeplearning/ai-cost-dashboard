import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type {
  AppliedHardwareOptionDto,
  HardwareComparisonSettings,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import type { Result } from '@/application/errors'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { CompareHardware } from '@/application/use-cases/compare-hardware'
import {
  HardwareComparisonScreen,
  type HardwareScreenState,
} from '@/presentation/components/hardware-comparison-screen'
import type { ChartHandlers, ChartLoader } from '@/presentation/components/hardware-curve-chart'
import type { HardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeGpuPriceCatalogRepository,
  FakeSelfHostCandidateRepository,
  priceEntry,
  syntheticPriceCatalog,
} from '../../../support/benchmarks'

/** 그래프 라이브러리 대신 그린 설정을 기록하고, 사용자가 그래프를 누른 것처럼 호출한다. */
function fakeChart() {
  const renders: HardwareChartSpec[] = []
  let handlers: ChartHandlers | undefined
  const resetZoom = vi.fn()
  const loader: ChartLoader = async () => ({
    mount: (_element, chartHandlers) => {
      handlers = chartHandlers
      return {
        render: (spec) => {
          renders.push(spec)
        },
        resetZoom,
        resize: () => {},
        dispose: () => {},
      }
    },
  })
  return {
    loader,
    renders,
    resetZoom,
    last: () => renders.at(-1),
    pick: (x: number) => handlers?.onPick(x),
  }
}

/** 월 40B토큰, 운영점 30, H100 참고 추정가 적용이다. B200 $44,800, A100 $59,400, H100 $75,460 순서다. */
const LARGE: HardwareComparisonSettings = {
  monthlyTokens: '40000000000',
  operatingPoint: '30',
  hardware: { h100: { useReference: true } },
}

function setup(
  options: {
    readonly settings?: HardwareComparisonSettings
    readonly loader?: ChartLoader
    readonly snapshotId?: string
    readonly prices?: GpuPriceCatalog
  } = {},
) {
  const useCase = new CompareHardware({
    referenceData: new FakeReferenceDataRepository(syntheticRelease()),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository({
      ...comparisonSnapshot(),
      ...(options.snapshotId === undefined ? {} : { snapshotId: options.snapshotId }),
    }),
    candidates: new FakeSelfHostCandidateRepository(),
    prices: new FakeGpuPriceCatalogRepository(options.prices),
  })
  const calls: HardwareComparisonSettings[] = []
  const states: HardwareScreenState[] = []
  const chart = fakeChart()
  render(
    <HardwareComparisonScreen
      initialScenario={syntheticScenario()}
      services={{
        compareHardware: (input, settings) => {
          calls.push(settings)
          return useCase.execute(input, settings)
        },
      }}
      initialState={{ settings: options.settings ?? LARGE }}
      onStateChange={(state) => states.push(state)}
      chartLoader={options.loader ?? chart.loader}
    />,
  )
  return { calls, states, chart, user: userEvent.setup() }
}

const valuesPanel = () => screen.getByRole('region', { name: /운영점 .*토큰\/초에서 읽은 값/ })
const listNames = (name: string) =>
  within(within(valuesPanel()).getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.getAttribute('data-hardware'))
const rowNames = () => listNames('측정 곡선 하드웨어의 월 비용 순서')

describe('HardwareComparisonScreen 조건과 그래프', () => {
  async function fixedEvidenceView() {
    const scenario = syntheticScenario()
    const compare = new CompareHardware({
      referenceData: new FakeReferenceDataRepository(syntheticRelease()),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
      prices: new FakeGpuPriceCatalogRepository(),
    })
    const result = await compare.execute(scenario, LARGE)
    if (!result.ok) throw new Error('합성 공개 GPU 비교 준비 실패')
    return { scenario, value: result.value }
  }
  it('선택 콜백이 없는 Main에는 새 검토 근거 버튼이 없습니다', async () => {
    setup()
    await screen.findByRole('region', { name: /운영점 .*토큰\/초에서 읽은 값/ })
    expect(screen.queryByRole('button', { name: /검토 근거 선택/ })).not.toBeInTheDocument()
  })
  it('GPU 읽기 선택은 측정 recipe와 가격 항목을 구분하며 기존 적용을 호출하지 않습니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    const onEvidenceSelection = vi.fn<(selection: SupplyChainEvidenceSelection | null) => void>()
    const onScenarioChange = vi.fn()
    const applyHardwareOption = vi.fn(async () => ({
      ok: true as const,
      value: {
        scenario,
        optionId: 'unused',
        optionName: 'unused',
        workloadId: value.workloadId,
        operatingPoint: value.operatingPoint,
        operatingPointSource: value.operatingPointSource,
      },
    }))
    render(
      <HardwareComparisonScreen
        initialScenario={scenario}
        services={{ compareHardware: async () => ({ ok: true, value }), applyHardwareOption }}
        initialState={{ settings: LARGE }}
        chartLoader={fakeChart().loader}
        onEvidenceSelection={onEvidenceSelection}
        onScenarioChange={onScenarioChange}
      />,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'B200 검토 근거 선택' }))
    const row = value.hardware.find((row) => row.hardwareId === 'b200')!
    expect(onEvidenceSelection).toHaveBeenCalledTimes(1)
    expect(onEvidenceSelection).toHaveBeenCalledWith({
      kind: 'gpu_recipe',
      benchmark: {
        snapshotId: value.source.snapshotId,
        contentHash: value.source.contentHash,
        modelKey: value.model.key,
        scenarioId: value.scenario.id,
        precision: value.precision,
        hardwareId: 'b200',
        curveId: row.curve!.id,
      },
      price:
        row.price?.entry === undefined
          ? null
          : { catalogId: value.priceCatalog.catalogId, entryId: row.price.entry.id },
    })
    expect(applyHardwareOption).not.toHaveBeenCalled()
    expect(onScenarioChange).not.toHaveBeenCalled()
  })
  it('측정 curve 없는 참고 추정 GPU를 등록 recipe로 만들지 않습니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    render(
      <HardwareComparisonScreen
        initialScenario={scenario}
        services={{ compareHardware: async () => ({ ok: true, value }) }}
        initialState={{ settings: LARGE }}
        chartLoader={fakeChart().loader}
        onEvidenceSelection={vi.fn()}
      />,
    )
    await screen.findByRole('region', { name: /운영점 .*토큰\/초에서 읽은 값/ })
    expect(screen.queryByRole('button', { name: 'A100 검토 근거 선택' })).not.toBeInTheDocument()
  })
  it('측정 출처 전환 중에는 이전 recipe 선택을 해제합니다', async () => {
    const { scenario, value } = await fixedEvidenceView()
    const onEvidenceSelection = vi.fn<(selection: SupplyChainEvidenceSelection | null) => void>()
    const props = {
      initialScenario: scenario,
      initialState: { settings: LARGE },
      chartLoader: fakeChart().loader,
      onEvidenceSelection,
    }
    const first = { compareHardware: async () => ({ ok: true as const, value }) }
    let complete!: (result: { ok: true; value: typeof value }) => void
    const second = {
      compareHardware: () =>
        new Promise<{ ok: true; value: typeof value }>((resolve) => {
          complete = resolve
        }),
    }
    const ui = render(<HardwareComparisonScreen {...props} services={first} />)
    const old = await screen.findByRole('button', { name: 'B200 검토 근거 선택' })
    await userEvent.click(old)
    ui.rerender(<HardwareComparisonScreen {...props} services={second} />)
    await waitFor(() => expect(onEvidenceSelection).toHaveBeenLastCalledWith(null))
    await userEvent.click(old)
    expect(onEvidenceSelection).toHaveBeenCalledTimes(2)
    await act(async () =>
      complete({
        ok: true,
        value: {
          ...value,
          source: { ...value.source, snapshotId: 'inferencex-next', contentHash: 'b'.repeat(64) },
        },
      }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'B200 검토 근거 선택' }))
    expect(onEvidenceSelection.mock.calls[2]?.[0]).toMatchObject({
      benchmark: { snapshotId: 'inferencex-next' },
    })
  })
  it('조건 막대에 대상 업무, 모델, 측정 길이, 정밀도, 운영점 입력(숫자와 슬라이더)을 표시한다', async () => {
    // Arrange
    setup()

    // Assert
    const conditions = await screen.findByRole('region', { name: '비교 조건' })
    expect(screen.queryByText(/‘조합에 적용’은/)).toBeNull()
    expect(within(conditions).getByLabelText('대상 업무')).toHaveValue('chat')
    expect(within(conditions).getByLabelText('모델')).toHaveValue('alpha-bench')
    expect(within(conditions).getByLabelText('측정 길이')).toHaveValue('')
    expect(within(conditions).getByLabelText('정밀도')).toHaveValue('fp8')
    expect(within(conditions).getByRole('spinbutton', { name: '운영점(토큰/초)' })).toHaveValue(30)
    expect(within(conditions).getByRole('slider', { name: '운영점 조절' })).toHaveValue('30')
    expect(
      within(conditions).getByText(/업무 길이 1,000·1,000토큰에 가장 가까운 1k\/1k/),
    ).toBeTruthy()
  })

  it('지표 선택 버튼 3개로 그래프의 세로축 지표를 바꾼다', async () => {
    // Arrange
    const { chart, user } = setup()
    await waitFor(() => expect(chart.last()?.metric).toBe('throughput'))
    const group = screen.getByRole('group', { name: '세로축 지표' })
    const buttons = within(group).getAllByRole('button')

    // Act
    await user.click(within(group).getByRole('button', { name: '1M 토큰당 비용' }))

    // Assert
    expect(buttons.map((button) => button.textContent)).toEqual([
      'GPU당 처리량',
      '1M 토큰당 비용',
      '$1당 토큰',
    ])
    expect(within(group).getByRole('button', { name: '1M 토큰당 비용' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() => expect(chart.last()?.metric).toBe('costPerMillion'))
  })

  it('구간별 최저 비용 띠와 측정 출처를 그래프 아래에 표시하고, 화면 낭독기용 요약은 그래프의 설명으로 1회만 둔다', async () => {
    // Arrange
    setup()

    // Assert
    const band = await screen.findByRole('list', { name: '응답 속도 구간별 최저 비용' })
    expect(within(band).getByText('20~25 H100')).toBeTruthy()
    expect(within(band).getByText('25~90 B200')).toBeTruthy()
    expect(screen.getAllByText(/GPU당 처리량 곡선 2개다/)).toHaveLength(1)
    expect(screen.getByRole('img', { name: '하드웨어별 곡선 그래프' })).toHaveAccessibleDescription(
      /GPU당 처리량 곡선 2개다/,
    )
    expect(
      screen.getByText(/SemiAnalysis InferenceX™ · 2026-09-29 조회 · 스냅숏 inferencex-2026-09-29/),
    ).toBeTruthy()
  })

  it('측정 지표가 평균 사용자당 응답 속도이고, 첫 토큰 지연과 꼬리 지연은 포함하지 않음을 출처와 함께 알린다(2C 5-6)', async () => {
    // Arrange
    setup()

    // Assert
    expect(
      await screen.findByText(
        '응답 속도는 평균 사용자당 초당 토큰이고, 처리량은 GPU 1개의 초당 토큰(입력·출력 합계)이다. 첫 토큰 지연과 꼬리 지연(p99)은 측정 곡선에 포함하지 않으므로, 이 화면의 비교에 반영하지 않는다.',
      ),
    ).toBeVisible()
  })

  it('공개 발행 릴리스의 곡선이면, 출처 줄에 스냅숏 ID 대신 발행 버전과 발행일을 표시한다(2C 5-6)', async () => {
    // Arrange
    setup({ snapshotId: 'release-pub-20260930-0123456789ab' })

    // Assert
    expect(
      await screen.findByText(
        'SemiAnalysis InferenceX™ · 2026-09-29 발행 · 공개 발행 버전 pub-20260930-0123456789ab',
      ),
    ).toBeVisible()
  })

  it('그래프를 누른 위치를 운영점으로 사용하고, 화면 상태에 기록한다', async () => {
    // Arrange
    const { chart, calls, states } = setup()
    await waitFor(() => expect(chart.renders.length).toBeGreaterThan(0))

    // Act
    chart.pick(44.6)

    // Assert
    await waitFor(() => expect(calls.at(-1)?.operatingPoint).toBe('45'))
    await waitFor(() => expect(states.at(-1)).toMatchObject({ settings: { operatingPoint: '45' } }))
  })

  it('범례는 하드웨어별 버튼이고, 키보드로 곡선을 숨기거나 다시 표시하며, 눌림 상태로 표시 여부를 알린다', async () => {
    // Arrange
    const { chart, states, user } = setup()
    const legend = await screen.findByRole('group', { name: '그래프에 표시할 하드웨어' })
    const h100 = within(legend).getByRole('button', { name: 'H100' })
    const hiddenOf = (hardwareId: string) =>
      chart.last()?.series.find((item) => item.hardwareId === hardwareId)?.hidden

    // Act
    h100.focus()
    await user.keyboard('{Enter}')

    // Assert: 버튼 순서는 그래프 계열의 순서(하드웨어 목록 순서)와 같다.
    expect(
      within(legend)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['H100', 'B200'])
    expect(h100).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() => expect(hiddenOf('h100')).toBe(true))
    expect(states.at(-1)).toMatchObject({ hidden: ['h100'] })

    // Act
    await user.keyboard(' ')

    // Assert
    expect(h100).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(hiddenOf('h100')).toBe(false))
  })

  it('원래 크기 복원 버튼은 그래프의 확대를 되돌린다', async () => {
    // Arrange
    const { chart, user } = setup()
    await waitFor(() => expect(chart.renders.length).toBeGreaterThan(0))

    // Act
    await user.click(screen.getByRole('button', { name: '원래 크기로 보기' }))

    // Assert
    expect(chart.resetZoom).toHaveBeenCalledTimes(1)
  })
})

describe('HardwareComparisonScreen 운영점 값', () => {
  it('운영점 값 영역은 그래프와 같은 패널 안에 있고, 월 비용이 낮은 순서로 GPU 수와 월 비용을 표시한다', async () => {
    // Arrange
    setup()

    // Assert
    const panel = await screen.findByRole('region', { name: 'GPU 하드웨어 곡선' })
    expect(within(panel).getByRole('region', { name: '운영점 30토큰/초에서 읽은 값' })).toBeTruthy()
    expect(rowNames()).toEqual(['b200', 'h100'])
    const b200 = within(valuesPanel()).getAllByRole('listitem')[0] as HTMLElement
    expect(within(b200).getByText('GPU 15개')).toBeTruthy()
    expect(within(b200).getByText('$44,800/월')).toBeTruthy()
  })

  it('운영점을 바꾸면, 값과 순서가 바뀌고, 측정 범위 밖 하드웨어는 값을 계산하지 않는다', async () => {
    // Arrange
    const { user } = setup()
    const input = await screen.findByRole('spinbutton', { name: '운영점(토큰/초)' })

    // Act
    await user.clear(input)
    await user.type(input, '80')

    // Assert: B200은 80에서 425토큰/초라 GPU 48개가 필요하고, H100의 측정 범위는 20~40이다.
    await screen.findByRole('region', { name: '운영점 80토큰/초에서 읽은 값' })
    expect(rowNames()).toEqual(['b200', 'h100'])
    const h100 = within(valuesPanel()).getAllByRole('listitem')[1] as HTMLElement
    expect(within(h100).getByText('측정 범위 밖(20~40토큰/초)')).toBeTruthy()
  })

  it('근사값, 가격 입력 필요, 추정 처리량 상태를 문구로 표시한다', async () => {
    // Arrange
    setup({ settings: { operatingPoint: '30' } })

    // Assert
    await screen.findByRole('region', { name: '운영점 30토큰/초에서 읽은 값' })
    const items = within(valuesPanel()).getAllByRole('listitem')
    const byId = (id: string) =>
      items.find((item) => item.getAttribute('data-hardware') === id) as HTMLElement
    expect(within(byId('b200')).getByText('근사값')).toBeTruthy()
    expect(within(byId('h100')).getByText('가격 입력 필요')).toBeTruthy()
    expect(within(byId('a100')).getByText('추정 처리량')).toBeTruthy()
  })

  it('가격 출처를 표시하고, 가격 항목 선택, 조직 견적 입력, 참고 추정가 적용을 조작 값으로 보낸다', async () => {
    // Arrange
    const { calls, user } = setup({ settings: { operatingPoint: '30' } })
    await screen.findByRole('region', { name: '운영점 30토큰/초에서 읽은 값' })
    const byId = (id: string) =>
      within(valuesPanel())
        .getAllByRole('listitem')
        .find((item) => item.getAttribute('data-hardware') === id) as HTMLElement
    expect(within(byId('b200')).getByText('공개 임대 가격 · Lambda · 2026-09-29 조회')).toBeTruthy()

    // Act
    await user.selectOptions(within(byId('b200')).getByLabelText('B200 가격'), 'cloud-b200-8x')
    await user.click(within(byId('h100')).getByRole('checkbox', { name: 'H100 참고 추정가 적용' }))
    await user.type(within(byId('a100')).getByLabelText('A100 조직 견적(USD/GPU·시간)'), '1.5')

    // Assert
    await waitFor(() =>
      expect(calls.at(-1)?.hardware).toEqual({
        b200: { entryId: 'cloud-b200-8x' },
        h100: { useReference: true },
        a100: { orgQuote: '1.5' },
      }),
    )
    await waitFor(() =>
      expect(
        within(byId('h100')).getByText('참고 추정가(SemiAnalysis) · 2026-09-29 조회'),
      ).toBeTruthy(),
    )
  })

  it('가격 지역을 아시아로 바꾸면, 조작 값으로 보내고, 아시아 범위 중앙값과 가격 항목의 도시를 표시한다(아시아 가격 4단계)', async () => {
    // Arrange: 기본 범위 B200 중앙값은 Lambda $4이고, 아시아 범위 중앙값은 AWS 도쿄 $7이다.
    const prices = syntheticPriceCatalog([
      ...syntheticPriceCatalog().entries,
      { ...priceEntry('aws-b200-asia', 'b200', '7', '8', 'AWS'), region: 'ap-northeast-1' },
    ])
    const { calls, user } = setup({ settings: { operatingPoint: '30' }, prices })
    const conditions = await screen.findByRole('region', { name: '비교 조건' })
    const select = within(conditions).getByLabelText('가격 지역')
    expect(select).toHaveValue('default')
    expect(within(conditions).getByText(/대부분 미국 지역 가격이다/)).toBeTruthy()
    const b200 = () =>
      within(valuesPanel())
        .getAllByRole('listitem')
        .find((item) => item.getAttribute('data-hardware') === 'b200') as HTMLElement

    // Act
    await user.selectOptions(select, 'asia')

    // Assert
    await waitFor(() => expect(calls.at(-1)?.priceRegion).toBe('asia'))
    await waitFor(() =>
      expect(within(b200()).getByText('공개 임대 가격 · AWS · 2026-09-29 조회')).toBeTruthy(),
    )
    expect(
      within(conditions).getByText(/서울·도쿄·싱가포르 지역과 모든 지역 공통 가격/),
    ).toBeTruthy()
    const option = within(within(b200()).getByLabelText('B200 가격')).getByRole('option', {
      name: /AWS/,
    })
    expect(option.textContent).toContain('도쿄')

    // Act: 기본으로 되돌리면, 조작 값에서 가격 지역을 지운다.
    await user.selectOptions(select, 'default')

    // Assert
    await waitFor(() => expect(calls.at(-1)).not.toHaveProperty('priceRegion'))
  })

  it('운영점 값 행마다 처리량의 측정 출처를 가격 출처와 함께 표시하고, 측정일은 줄을 바꾸지 않는 별도 요소에 둔다', async () => {
    // Arrange
    setup({ settings: { operatingPoint: '30' } })
    const fullText = (text: string) => (_: string, element: Element | null) =>
      element?.textContent === text

    // Assert
    await screen.findByRole('region', { name: '운영점 30토큰/초에서 읽은 값' })
    const items = within(valuesPanel()).getAllByRole('listitem')
    const byId = (id: string) =>
      items.find((item) => item.getAttribute('data-hardware') === id) as HTMLElement
    expect(
      within(byId('b200')).getByText(
        fullText('측정 출처: SemiAnalysis InferenceX™ · 측정일 2026-09-18'),
      ),
    ).toBeTruthy()
    expect(within(byId('b200')).getByText('측정일 2026-09-18').tagName).toBe('SPAN')
    expect(
      within(byId('h100')).getByText(
        fullText('측정 출처: SemiAnalysis InferenceX™ · 측정일 2026-09-18'),
      ),
    ).toBeTruthy()
    expect(
      within(byId('a100')).getByText('처리량 출처: 추정값(공개 벤치마크 측정 없음)'),
    ).toBeTruthy()
    for (const item of items) {
      expect(item.textContent).toMatch(/측정 출처|처리량 출처/)
      expect(item.textContent).toMatch(/공개 임대 가격|조직 견적|참고 추정가|가격 설정에서/)
    }
  })

  it('추정 처리량 하드웨어는 측정 곡선 하드웨어의 순위에 넣지 않고, 별도의 추정값 대안 목록에 표시한다', async () => {
    // Arrange
    setup()

    // Assert
    await screen.findByRole('region', { name: '운영점 30토큰/초에서 읽은 값' })
    expect(rowNames()).not.toContain('a100')
    expect(within(valuesPanel()).getByRole('heading', { name: '추정값 대안' })).toBeTruthy()
    expect(listNames('추정값 대안')).toEqual(['a100'])
  })

  it('화면 위쪽에 같은 등급 API와 가장 낮은 측정 하드웨어의 월 비용 비교를 결론 문장으로 표시한다', async () => {
    // Arrange
    setup()

    // Assert: API $30,000은 B200 $44,800보다 월 $14,800 낮다.
    const conclusion = await screen.findByRole('region', { name: '비교 결론' })
    expect(conclusion).toHaveTextContent(
      '이 조건에서는 API api-balanced의 월 비용이 가장 낮다. 가장 낮은 측정 하드웨어 B200보다 월 $14,800 낮다.',
    )
  })

  it('조건 요약 줄에 선택한 모델과 측정 길이의 전체 이름을 표시한다', async () => {
    // Arrange
    setup()

    // Assert
    const conditions = await screen.findByRole('region', { name: '비교 조건' })
    expect(within(conditions).getByText('선택 조건: Alpha-Bench · FP8 · 1k/1k')).toBeTruthy()
  })

  it('같은 등급 API 대안의 월 비용을 비교 기준으로 표시한다', async () => {
    // Arrange
    setup()

    // Assert
    expect(
      await screen.findByText('같은 등급 API 중 가장 낮은 월 비용: API api-balanced $30,000/월'),
    ).toBeTruthy()
  })
})

describe('HardwareComparisonScreen 그래프를 불러오지 못한 경우', () => {
  it('대체 문구와 운영점 값 영역을 표시하고, 화면 오류가 발생하지 않는다', async () => {
    // Arrange
    setup({ loader: () => Promise.reject(new Error('chunk load failed')) })

    // Assert
    expect(
      await screen.findByText(
        '그래프를 불러오지 못했다. 운영점 값과 구간별 최저 비용은 계속 확인할 수 있다.',
      ),
    ).toBeTruthy()
    expect(valuesPanel()).toBeTruthy()
    expect(rowNames()).toEqual(['b200', 'h100'])
    expect(listNames('추정값 대안')).toEqual(['a100'])
  })
})

describe('HardwareComparisonScreen 조합에 적용', () => {
  function dependencies() {
    return {
      referenceData: new FakeReferenceDataRepository(syntheticRelease()),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
      prices: new FakeGpuPriceCatalogRepository(),
    }
  }

  /** hold가 true인 동안 비교 요청은 release를 호출할 때까지 결과를 반환하지 않는다. */
  interface CompareGate {
    hold: boolean
    release: () => void
  }

  function setupApply(
    apply?: (
      input: ScenarioInput,
      request: { hardwareId: string; settings: HardwareComparisonSettings },
    ) => Promise<Result<AppliedHardwareOptionDto>>,
    options: { readonly scenario?: ScenarioInput; readonly gate?: CompareGate } = {},
  ) {
    const compare = new CompareHardware(dependencies())
    const applyUseCase = new ApplyHardwareOption(dependencies())
    const changes: ScenarioInput[] = []
    const requests: { hardwareId: string; settings: HardwareComparisonSettings }[] = []
    const { gate } = options
    const rendered = render(
      <HardwareComparisonScreen
        initialScenario={options.scenario ?? syntheticScenario()}
        services={{
          compareHardware: async (input, settings) => {
            const result = await compare.execute(input, settings)
            if (gate?.hold === true) {
              await new Promise<void>((resolve) => {
                gate.release = resolve
              })
            }
            return result
          },
          applyHardwareOption: (input, request) => {
            requests.push(request)
            return apply === undefined
              ? applyUseCase.execute(input, request)
              : apply(input, request)
          },
        }}
        initialState={{ settings: LARGE }}
        chartLoader={fakeChart().loader}
        onScenarioChange={(scenario) => changes.push(scenario)}
        mixHrefFor={() => '/mix?s=applied'}
      />,
    )
    return { ...rendered, changes, requests, user: userEvent.setup() }
  }

  const applyButton = (hardware: string) =>
    screen.findByRole('button', { name: `${hardware} 하드웨어를 업무 chat 업무의 조합에 적용` })

  it('업무·모델 변경으로 화면이 해제된 뒤 이전 GPU 적용 응답을 저장하지 않는다', async () => {
    let finish!: (result: Result<AppliedHardwareOptionDto>) => void
    const pending = new Promise<Result<AppliedHardwareOptionDto>>((resolve) => {
      finish = resolve
    })
    const { changes, user, unmount } = setupApply(async () => pending)
    await user.click(await applyButton('B200'))
    unmount()
    const value = await new ApplyHardwareOption(dependencies()).execute(syntheticScenario(), {
      hardwareId: 'b200',
      settings: LARGE,
    })
    await act(async () => {
      finish(value)
      await pending
    })
    expect(changes).toEqual([])
  })

  it('가격이 있고, 운영점이 측정 범위 안인 측정 하드웨어에만 조합에 적용 버튼을 둔다', async () => {
    // Arrange
    setupApply()

    // Assert
    expect(await applyButton('B200')).toHaveTextContent('조합에 적용')
    expect(await applyButton('H100')).toBeTruthy()
    const a100 = within(valuesPanel())
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('data-hardware') === 'a100')
    expect(within(a100 as HTMLElement).queryByRole('button', { name: /조합에 적용/ })).toBeNull()
  })

  it('적용 버튼을 누르면, 현재 조작 값으로 적용하고, 바뀐 시나리오와 결과 문구, 조합 화면 링크를 표시한다', async () => {
    // Arrange
    const { changes, requests, user } = setupApply()

    // Act
    await user.click(await applyButton('B200'))

    // Assert
    const status = screen.getByRole('status', { name: '하드웨어 적용 결과' })
    await waitFor(() =>
      expect(status).toHaveTextContent(
        'NeoCloud GPU · B200 대안을 업무 chat 업무에 적용했다. 운영점 30토큰/초, 가격, 임대 단위를 시나리오에 저장했다.',
      ),
    )
    expect(requests).toEqual([{ hardwareId: 'b200', settings: LARGE }])
    expect(changes.map(({ selection }) => selection.chat)).toEqual(['hw-b200'])
    expect(within(status).getByRole('link', { name: '업무별 조합에서 확인' })).toHaveAttribute(
      'href',
      '/mix?s=applied',
    )
  })

  it('응답 속도 목표가 있는 업무에 적용하면, 결과 문구에 화면의 운영점 대신 저장한 목표 응답 속도를 알린다', async () => {
    // Arrange: 화면의 운영점은 30토큰/초이고, 업무 chat의 응답 속도 목표는 50토큰/초다.
    const { requests, user } = setupApply(undefined, {
      scenario: withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    })

    // Act
    await user.click(await applyButton('B200'))

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '하드웨어 적용 결과' })).toHaveTextContent(
        'NeoCloud GPU · B200 대안을 업무 chat 업무에 적용했다. 업무의 응답 속도 목표가 있으므로, 목표 응답 속도 50토큰/초를 운영점으로 저장했고, 가격과 임대 단위도 시나리오에 저장했다.',
      ),
    )
    expect(requests).toEqual([{ hardwareId: 'b200', settings: LARGE }])
  })

  it('조작 값을 바꿔 다시 계산하는 동안에는 적용 버튼을 비활성으로 두고, 계산이 끝나면, 다시 활성으로 바꾼다', async () => {
    // Arrange: 첫 계산이 끝난 뒤의 비교 요청은 release를 호출할 때까지 대기한다.
    const gate: CompareGate = { hold: false, release: () => {} }
    const { user } = setupApply(undefined, { gate })
    expect(await applyButton('B200')).toBeEnabled()
    gate.hold = true
    const input = screen.getByRole('spinbutton', { name: '운영점(토큰/초)' })

    // Act
    await user.clear(input)
    await user.type(input, '40')

    // Assert
    expect(await applyButton('B200')).toBeDisabled()
    gate.hold = false
    gate.release()
    await waitFor(async () => expect(await applyButton('B200')).toBeEnabled())
  })

  it('가격의 단가 조건이 시나리오와 다르면, 적용 문구와 별도인 경고 안내로 추천 후보에서 제외되고, 비교만 표시될 수 있음을 알린다', async () => {
    // Arrange: B200의 기본 가격(Lambda)은 온디맨드이고, 시나리오의 단가 조건은 1년 예약이다.
    const { user } = setupApply()

    // Act
    await user.click(await applyButton('B200'))

    // Assert: 안내는 적용 결과 영역 안에 있어, 화면 낭독기가 적용 문구와 함께 읽는다.
    const status = screen.getByRole('status', { name: '하드웨어 적용 결과' })
    const notice = await within(status).findByRole('note', { name: '단가 조건 안내' })
    expect(notice).toHaveTextContent(
      '가격의 단가 조건(온디맨드)이 시나리오의 단가 조건(1년 예약)과 다르다. 따라서 추천 조합과 절감 기회는 적용한 대안을 후보로 사용하지 않고, 적용한 대안을 단가 조건이 다른 GPU 임대 대안과 함께 선택하면, 요약은 결론 대신 비교만 표시한다. 같은 단가 조건의 가격 항목을 선택하거나 조직 견적을 입력하면, 단가 조건을 맞출 수 있다.',
    )
    expect(within(status).getByText(/대안을 업무 chat 업무에 적용했다/)).not.toHaveTextContent(
      '단가 조건',
    )
  })

  it('가격의 단가 조건이 시나리오와 같으면, 단가 조건 안내를 표시하지 않는다', async () => {
    // Arrange: 조직 견적은 시나리오의 단가 조건을 사용한다.
    const { user } = setupApply(async (input, request) =>
      new ApplyHardwareOption(dependencies()).execute(input, {
        ...request,
        settings: { ...request.settings, hardware: { b200: { orgQuote: '3.5' } } },
      }),
    )

    // Act
    await user.click(await applyButton('B200'))

    // Assert
    const status = screen.getByRole('status', { name: '하드웨어 적용 결과' })
    await waitFor(() => expect(status).toHaveTextContent('적용했다.'))
    expect(status).not.toHaveTextContent('단가 조건')
    expect(within(status).queryByRole('note')).toBeNull()
  })

  it('적용하지 못하면, 사유를 알리고, 시나리오를 바꾸지 않는다', async () => {
    // Arrange
    const { changes, user } = setupApply(async () => ({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        message: '시나리오 입력이 규칙을 벗어났다.',
        issues: [
          {
            path: 'hardwareComparison.hardware.b200',
            code: 'PRICE_REQUIRED',
            message: '가격을 입력하거나 선택해야 적용할 수 있다',
          },
        ],
      },
    }))

    // Act
    await user.click(await applyButton('B200'))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '조합에 적용하지 못했다: 가격을 입력하거나 선택해야 적용할 수 있다',
    )
    expect(changes).toEqual([])
  })
})
