import { describe, expect, it } from 'vitest'
import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { crossoverStatement } from '@/presentation/view-models/crossover-text'
import { measuredCurve, syntheticScenario } from '../../../support/application'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { crossoverFixture } from '../../../support/presentation'

async function statementOf(settings = {}) {
  const { overview, view } = await crossoverFixture(settings)
  const name = (optionId: string) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
  return { view, name, statement: crossoverStatement(view, name) }
}

describe('crossoverStatement', () => {
  it('선택 사용량에서 월 비용이 가장 낮은 대안과 두 번째 대안과의 차이를 문장으로 만든다', async () => {
    // Act
    const { statement } = await statementOf()

    // Assert
    expect(statement.heading).toBe('월 500M 토큰 · Balanced 등급의 월 비용')
    expect(statement.headline).toBe(
      '월 500M 토큰에서는 API api-balanced의 월 비용이 가장 낮다. 두 번째로 낮은 API 프리미엄보다 월 $1.08K 낮다.',
    )
  })

  it('API 대안마다 전환 지점을 찾았는지 문장으로 알린다', async () => {
    // Act
    const { statement } = await statementOf()

    // Assert
    expect(statement.crossovers).toEqual([
      '월 1M~10B 토큰 범위에서는 GPU 임대의 월 비용이 API api-balanced 이하가 되지 않는다.',
      '월 사용량이 601M 토큰에 이르면 GPU 임대의 월 비용이 API 프리미엄 이하가 된다.',
    ])
  })

  it('운영 고정비만으로 API 비용 이상이면 처리량을 높여도 낮아지지 않는다고 알린다', async () => {
    // Act
    const { statement } = await statementOf()

    // Assert
    expect(statement.threshold).toBe(
      '운영 고정비(월 $1K)만으로 API api-balanced의 월 비용($360) 이상이다. 처리량을 높여도 GPU 임대의 월 비용이 API api-balanced 이하가 되지 않는다.',
    )
  })

  it('자체 운영이 더 비싸면 필요한 최소 처리량과 현재 가정을 함께 알린다', async () => {
    // Act
    const { statement } = await statementOf({
      operatingCostPerMonth: '0',
      monthlyTokens: '5000000000',
    })

    // Assert
    expect(statement.threshold).toBe(
      '선택한 월 사용량에서 GPU 임대의 월 비용이 API api-balanced 이하가 되려면, GPU당 월 처리량이 1.3B 토큰 이상이어야 한다. 현재 가정은 GPU당 월 1B 토큰(추정값)이다.',
    )
  })

  it('처리량 곡선을 적용했으면 임계값은 곡선의 모든 측정점을 같은 비율로 바꾼 값이라고 알린다', async () => {
    // Arrange
    const { overview, view } = await crossoverFixture(
      { operatingCostPerMonth: '0', monthlyTokens: '5000000000' },
      { ...syntheticScenario(), throughput: measuredCurve() },
    )
    const name = (optionId: string) =>
      overview.options.find((option) => option.optionId === optionId)?.name ?? optionId

    // Act
    const statement = crossoverStatement(view, name)

    // Assert
    expect(statement.threshold).toBe(
      '선택한 월 사용량에서 GPU 임대의 월 비용이 API api-balanced 이하가 되려면, GPU당 월 처리량이 1.3B 토큰 이상이어야 한다. 현재 가정은 GPU당 월 1B 토큰(측정값)이다. 처리량 곡선이 있으면 곡선의 모든 측정점이 같은 비율로 달라진다고 가정한다.',
    )
  })

  it('하드웨어 대안은 공통 처리량 가정 대신 측정 곡선의 처리량과 근사값 여부를 현재 처리량으로 알린다', async () => {
    // Arrange: 월 5B 토큰에서 B200(GPU당 월 2,680,560,000토큰, $4/GPU·시간)은 GPU 2개, 월 $5,840이다.
    const { overview, view } = await crossoverFixture(
      { selfHostOptionId: 'hw-b200', operatingCostPerMonth: '0', monthlyTokens: '5000000000' },
      hardwareScenario(),
    )
    const name = (optionId: string) =>
      overview.options.find((option) => option.optionId === optionId)?.name ?? optionId

    // Act
    const statement = crossoverStatement(view, name)

    // Assert
    expect(statement.threshold).toBe(
      '선택한 월 사용량에서 NeoCloud GPU · B200의 월 비용이 API api-balanced 이하가 되려면, GPU당 월 처리량이 5B 토큰 이상이어야 한다. 현재 측정 곡선의 처리량은 GPU당 월 2.68B 토큰(측정 곡선, 근사값)이다.',
    )
  })

  it('하드웨어 대안의 측정 곡선 처리량을 산정하지 못하면, 산정하지 못했다고 알린다', async () => {
    // Arrange: chat 업무의 운영점 95토큰/초는 측정 범위(25~90토큰/초) 밖이다.
    const scenario = hardwareScenario([
      hardwareOptionInput({
        workloads: {
          chat: {
            curveId: hardwareOptionInput().workloads.chat?.curveId ?? '',
            operatingPoint: '95',
          },
          analysis: {
            curveId: hardwareOptionInput().workloads.analysis?.curveId ?? '',
            operatingPoint: '30',
          },
        },
      }),
    ])
    const { overview, view } = await crossoverFixture(
      { selfHostOptionId: 'hw-b200', operatingCostPerMonth: '0', monthlyTokens: '5000000000' },
      scenario,
    )
    const name = (optionId: string) =>
      overview.options.find((option) => option.optionId === optionId)?.name ?? optionId

    // Act
    const statement = crossoverStatement(view, name, { measuredSelfHost: true })

    // Assert
    expect(statement.threshold).toBe(
      '선택한 월 사용량에서 NeoCloud GPU · B200의 월 비용이 API api-balanced 이하가 되려면, GPU당 월 처리량이 5B 토큰 이상이어야 한다. 측정 범위 밖 운영점이 있어 측정 곡선의 처리량을 산정하지 못했다.',
    )
  })

  it('현재 처리량으로 이미 자체 운영이 낮으면 현재 가정과 최소 처리량을 알린다', async () => {
    // Act
    const { statement } = await statementOf({
      operatingCostPerMonth: '0',
      monthlyTokens: '5000000000',
      tokensPerGpuPerMonth: '10000000000',
    })

    // Assert
    expect(statement.headline).toMatch(/^월 5B 토큰에서는 GPU 임대의 월 비용이 가장 낮다\./)
    expect(statement.threshold).toBe(
      '현재 처리량 가정(GPU당 월 10B 토큰, 추정값)에서 GPU 임대의 월 비용이 API api-balanced 이하다. 선택한 월 사용량에서 API api-balanced 이하가 되는 최소 처리량은 GPU당 월 1.3B 토큰이다.',
    )
  })

  it('비용을 산정하지 못한 대안이 있으면 산정한 대안만으로 문장을 만들고 사유를 알린다', async () => {
    // Arrange: 1년 예약 단가가 없는 인스턴스 대안
    const { statement } = await statementOf({ selfHostOptionId: 'gpu-instance' })

    // Assert
    expect(statement.headline).toBe(
      '월 500M 토큰에서는 API api-balanced의 월 비용이 가장 낮다. 두 번째로 낮은 API 프리미엄보다 월 $1.08K 낮다.',
    )
    expect(statement.crossovers[0]).toBe(
      'GPU 인스턴스, API api-balanced의 전환 지점을 산정하지 못했다(단가 없음).',
    )
    expect(statement.threshold).toBe('처리량 임계값을 산정하지 못했다(단가 없음).')
  })

  it.each<[string, (view: CrossoverViewDto) => CrossoverViewDto, string]>([
    [
      '가장 낮은 두 대안의 금액이 같음',
      (view) => ({
        ...view,
        ranking: {
          ranked: [
            { optionId: 'api-balanced', rank: 1, amount: { amount: '10', currency: 'USD' } },
            { optionId: 'gpu-rental', rank: 1, amount: { amount: '10', currency: 'USD' } },
          ],
          excluded: [],
          gapToRunnerUp: { amount: '0', currency: 'USD' },
        },
      }),
      '월 500M 토큰에서는 API api-balanced, GPU 임대의 월 비용이 같고 가장 낮다.',
    ],
    [
      '산정한 대안이 하나',
      (view) => ({
        ...view,
        ranking: {
          ranked: [
            { optionId: 'api-balanced', rank: 1, amount: { amount: '10', currency: 'USD' } },
          ],
          excluded: [],
        },
      }),
      '월 500M 토큰에서 월 비용을 산정한 대안은 API api-balanced뿐이다.',
    ],
    [
      '산정한 대안이 없음',
      (view) => ({ ...view, ranking: { ranked: [], excluded: [] } }),
      '월 500M 토큰에서 월 비용을 산정한 대안이 없다.',
    ],
  ])('순위 문장: %s', async (_label, change, expected) => {
    // Arrange
    const { view, name } = await statementOf()

    // Act
    const statement = crossoverStatement(change(view), name)

    // Assert
    expect(statement.headline).toBe(expected)
  })

  it.each([
    [
      'MIN_CAPACITY_COST_EXCEEDS',
      'GPU 1개로 선택한 월 사용량을 처리해도, GPU 임대의 월 비용이 API api-balanced보다 높다.',
    ],
    [
      'NOT_FOUND_IN_RANGE',
      '탐색 범위 안에서 GPU 임대의 월 비용이 API api-balanced 이하가 되는 처리량을 찾지 못했다.',
    ],
  ])('처리량 임계값을 찾지 못한 사유 %s를 문장으로 알린다', async (reasonCode, expected) => {
    // Arrange
    const { view, name } = await statementOf()
    const changed: CrossoverViewDto = {
      ...view,
      threshold: { apiOptionId: 'api-balanced', result: { status: 'not_found', reasonCode } },
    }

    // Act & Assert
    expect(crossoverStatement(changed, name).threshold).toBe(expected)
  })

  it('전환 지점이 사용량 범위의 시작점이면 범위 시작부터 낮다고 알린다', async () => {
    // Arrange
    const { view, name } = await statementOf()
    const changed: CrossoverViewDto = {
      ...view,
      crossovers: [
        {
          apiOptionId: 'api-premium',
          result: {
            status: 'found',
            monthlyTokens: view.range.minMonthlyTokens,
            selfHostCost: { amount: '1', currency: 'USD' },
            apiCost: { amount: '2', currency: 'USD' },
          },
        },
      ],
    }

    // Act & Assert
    expect(crossoverStatement(changed, name).crossovers).toEqual([
      '사용량 범위의 시작(월 1M 토큰)부터 GPU 임대의 월 비용이 API 프리미엄 이하다.',
    ])
  })

  it('문장에 금지 표현이 없다', async () => {
    // Act
    const { statement } = await statementOf()

    // Assert
    const text = [statement.headline, ...statement.crossovers, statement.threshold, statement.note]
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(text.join(' ')).not.toContain(expression)
    }
  })
})
