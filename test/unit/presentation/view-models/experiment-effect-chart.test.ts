import { describe, expect, it } from 'vitest'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { experimentEffectChartModel } from '@/presentation/view-models/experiment-effect-chart'
import { formatMoney } from '@/presentation/view-models/format'
import { syntheticScenario } from '../../../support/application'
import { experimentsFixture, OVERLAPPING_EXPERIMENTS } from '../../../support/presentation'

// 차트 너비 800px에서 이름 영역은 168px, 금액 영역은 120px이므로 막대 영역은 168px부터 680px까지다.
const WIDTH = 800

describe('experimentEffectChartModel', () => {
  it('계산한 실험마다 행을 만들고, 두 개 이상이면 실험별 절감액 합계와 결합 결과 행을 더한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    expect(model.rows.map(({ key, reference }) => [key, reference])).toEqual([
      ['prompt_caching', false],
      ['batch_processing', false],
      ['sum', true],
      ['combined', false],
    ])
    expect(model.rows.map(({ difference }) => difference)).toEqual([
      { status: 'calculated', value: { amount: '-1530', currency: 'USD' } },
      { status: 'calculated', value: { amount: '-1800', currency: 'USD' } },
      { status: 'calculated', value: { amount: '-3330', currency: 'USD' } },
      { status: 'calculated', value: { amount: '-2947.5', currency: 'USD' } },
    ])
  })

  it('절감액을 0에서 오른쪽으로 그리고, 가장 큰 절감액을 덮는 눈금 척도를 사용한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    // 가장 큰 절감액 $3,330을 덮는 척도는 $0~$4,000이고 눈금 간격은 $1,000이다.
    expect(model.plot).toMatchObject({ left: 168, right: 680 })
    expect(model.zero).toBe(168)
    expect(model.ticks.map(({ value }) => value)).toEqual([0, 1000, 2000, 3000, 4000])
    const [caching, batch, sum, combined] = model.rows
    expect(caching?.bar?.x).toBe(168)
    expect(caching?.bar?.width).toBeCloseTo(195.84)
    expect(batch?.bar?.width).toBeCloseTo(230.4)
    expect(sum?.bar?.width).toBeCloseTo(426.24)
    expect(combined?.bar?.width).toBeCloseTo(377.28)
    expect(model.rows.map(({ tone }) => tone)).toEqual(['lower', 'lower', 'lower', 'lower'])
  })

  it('비용이 늘어나는 실험은 0에서 왼쪽으로 그리고 증가로 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture({
      promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '0.1' },
      commitment: { enabled: true, pricingCondition: 'on_demand' },
    })

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    // 캐시 절감 $1,530, 온디맨드 전환 증가 $17,520: 척도는 -$20,000~$5,000이다.
    expect(model.ticks.map(({ value }) => value)).toEqual([-20000, -15000, -10000, -5000, 0, 5000])
    expect(model.zero).toBeCloseTo(577.6)
    const commitment = model.rows.find(({ key }) => key === 'commitment')
    expect(commitment?.tone).toBe('higher')
    expect(commitment?.bar?.x).toBeCloseTo(218.7904)
    expect(commitment?.bar?.width).toBeCloseTo(358.8096)
  })

  it('계산한 실험이 하나이면 결합 결과가 같으므로 그 실험의 행만 만든다', async () => {
    // Arrange
    const { view } = await experimentsFixture({
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
    })

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    expect(model.rows.map(({ key }) => key)).toEqual(['batch_processing'])
  })

  it('계산한 실험이 없으면 행이 없다', async () => {
    // Arrange
    const { view } = await experimentsFixture({}, syntheticScenario())

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    expect(model.rows).toEqual([])
  })

  it('비용이 바뀌지 않은 실험만 있으면 0부터 시작하는 척도를 사용하되 0 눈금만 표시하고, 변화 없음으로 표시한다', async () => {
    // Arrange
    // 기본 처리량에서는 가동률을 높여도 analysis 업무에 필요한 GPU 수가 같으므로 차이가 0이다.
    const { view } = await experimentsFixture({
      gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' },
    })

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    expect(model.rows.map(({ key, tone, bar }) => [key, tone, bar?.width])).toEqual([
      ['gpu_operations', 'neutral', 0],
    ])
    // 금액이 모두 0이면 '$1~$4' 같은 눈금은 의미가 없으므로 0 눈금만 둔다.
    expect(model.ticks.map(({ label }) => label)).toEqual(['$0'])
    expect(model.zero).toBe(168)
  })

  it('금액을 산정하지 못한 행은 막대를 그리지 않고, 기준 금액의 확인된 부분합 통화로 눈금을 표기한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const unknown = { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: [] } as const
    const edited: ExperimentsViewDto = {
      ...view,
      base: {
        ...view.base,
        cumulative: { ...unknown, knownPartial: { amount: '100', currency: 'KRW' } },
      },
      experiments: view.experiments.map((item) =>
        item.kind === 'batch_processing' && item.outcome !== undefined
          ? { ...item, outcome: { ...item.outcome, difference: unknown } }
          : item,
      ),
    }

    // Act
    const model = experimentEffectChartModel(edited, WIDTH)

    // Assert
    const batch = model.rows.find(({ key }) => key === 'batch_processing')
    expect(batch).toMatchObject({ tone: 'neutral', reference: false })
    expect(batch?.bar).toBeUndefined()
    // 남은 절감액($1,530, $3,330, $2,947.5)을 덮는 척도는 0~4,000이고 눈금 간격은 1,000이다.
    expect(model.ticks.map(({ label }) => label)).toEqual(
      [0, 1000, 2000, 3000, 4000].map((value) =>
        formatMoney({ amount: String(value), currency: 'KRW' }),
      ),
    )
  })

  it('넓은 폭에서는 행 이름을 막대 영역 왼쪽에, 금액을 오른쪽에 둔다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    const [caching] = experimentEffectChartModel(view, WIDTH).rows

    // Assert
    expect(caching?.label).toEqual({ x: 156, y: 32, anchor: 'end' })
    expect(caching?.value).toEqual({ x: 692, y: 32, anchor: 'start' })
  })

  it('560px보다 좁으면 행 이름과 금액을 막대 위 줄에 두고, 막대 영역을 차트 폭 전체로 넓힌다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    const model = experimentEffectChartModel(view, 358)

    // Assert
    // 막대 영역은 양쪽 끝의 눈금 문구가 차트 밖으로 나가지 않도록 24px씩 띄운다.
    expect(model.plot).toMatchObject({ left: 24, right: 334 })
    const [caching, batch] = model.rows
    expect(caching?.label).toEqual({ x: 24, y: 24, anchor: 'start' })
    expect(caching?.value).toEqual({ x: 334, y: 24, anchor: 'end' })
    expect(caching?.y).toBe(42)
    expect((batch?.y ?? 0) - (caching?.y ?? 0)).toBe(52)
    expect(model.height).toBe(model.plot.bottom + 28)
    expect(model.ticks.map(({ value }) => value)).toEqual([0, 1000, 2000, 3000, 4000])
  })

  it('눈금 문구 사이가 64px보다 좁으면 0을 포함하는 눈금만 일정한 간격으로 남긴다', async () => {
    // Arrange: 척도는 -$20,000~$5,000이고 눈금 6개다. 358px에서 눈금 사이는 62px이다.
    const { view } = await experimentsFixture({
      promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '0.1' },
      commitment: { enabled: true, pricingCondition: 'on_demand' },
    })

    // Act
    const model = experimentEffectChartModel(view, 358)

    // Assert
    expect(model.ticks.map(({ value }) => value)).toEqual([-20000, -10000, 0])
    const positions = model.ticks.map(({ position }) => position)
    expect(Math.min(...positions.slice(1).map((x, index) => x - (positions[index] ?? 0)))).toBe(124)
  })

  it('행의 세로 위치는 순서대로 같은 간격이고, 높이는 행 수에 맞춘다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    const model = experimentEffectChartModel(view, WIDTH)

    // Assert
    const [first, second] = model.rows
    expect((second?.y ?? 0) - (first?.y ?? 0)).toBe(40)
    expect(model.height).toBe(model.plot.bottom + 28)
  })
})
