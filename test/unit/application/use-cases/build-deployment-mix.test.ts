import { describe, expect, it } from 'vitest'
import type { MixViewDto } from '@/application/dtos/mix-view'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import {
  convertedToKrw,
  FakeHasher,
  FakeReferenceDataRepository,
  measuredCurve,
  releaseWithPurchaseOption,
  releaseWithRentalSoftwareFee,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withoutRecord,
  withParticipation,
  withWorkload,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { d } from '../../../support/values'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

async function mixOf(
  scenario = syntheticScenario(),
  release = syntheticRelease(),
): Promise<MixViewDto> {
  const useCase = new BuildDeploymentMix({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
  const result = await useCase.execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

const cellOf = (view: MixViewDto, workloadId: string, optionId: string) =>
  view.cells.find((cell) => cell.workloadId === workloadId && cell.optionId === optionId)

describe('BuildDeploymentMix', () => {
  it('선택 조합과 기준안의 기간별 합계, 누적 금액, 차이를 계산한다', async () => {
    // Act
    const view = await mixOf()

    // Assert
    expect(view.selected.periods.map((period) => period.total)).toEqual([
      usd('14760'),
      usd('20760'),
    ])
    expect(view.selected.cumulative).toEqual(usd('35520'))
    expect(view.baseline.cumulative).toEqual(usd('19080'))
    expect(view.difference).toEqual(usd('16440'))
    expect(view.changeRate).toEqual({ status: 'calculated', value: '0.861635220126' })
    expect(view.selected.periods[1]?.cumulativeEvidence.formulaId).toBe('tco.cumulative')
  })

  it('칸 금액은 그 칸을 선택했을 때 업무에 배분되는 금액이고 조합 합계의 변화를 함께 보여준다', async () => {
    // Act
    const view = await mixOf()

    // Assert
    expect(cellOf(view, 'analysis', 'api-balanced')).toMatchObject({
      eligible: true,
      selected: false,
      baseline: true,
      cumulative: usd('1080'),
      totalIfSelected: usd('19080'),
      deltaIfSelected: usd('-16440'),
    })
    expect(cellOf(view, 'chat', 'gpu-rental')).toMatchObject({
      cumulative: usd('14016'),
      totalIfSelected: usd('24720'),
      deltaIfSelected: usd('-10800'),
    })
    expect(cellOf(view, 'analysis', 'gpu-rental')).toMatchObject({
      selected: true,
      cumulative: usd('17520'),
      deltaIfSelected: usd('0'),
    })
  })

  it('같은 업무에서 선택 시 합계가 같거나 낮고 품질 등급이 같거나 높은 대안이 있으면 우위를 잃은 칸으로 표시한다', async () => {
    // Act
    const view = await mixOf()

    // Assert
    // chat 업무를 GPU 임대로 옮기면 분석 업무와 GPU를 공유하므로 GPU 비용이 늘지 않는다.
    expect(cellOf(view, 'chat', 'api-basic')).toMatchObject({
      dominatedBy: 'gpu-rental',
      shownWhenDominantOnly: true,
    })
    expect(cellOf(view, 'chat', 'api-balanced')).toMatchObject({
      dominatedBy: 'gpu-rental',
      shownWhenDominantOnly: false,
    })
    expect(cellOf(view, 'chat', 'api-flagship')?.dominatedBy).toBeUndefined()
    expect(cellOf(view, 'chat', 'gpu-rental')?.dominatedBy).toBeUndefined()
    expect(cellOf(view, 'chat', 'gpu-instance')).toMatchObject({ shownWhenDominantOnly: true })
    expect(cellOf(view, 'chat', 'gpu-instance')?.dominatedBy).toBeUndefined()
    expect(cellOf(view, 'analysis', 'gpu-rental')).toMatchObject({
      dominatedBy: 'api-balanced',
      shownWhenDominantOnly: true,
    })
    expect(cellOf(view, 'agent', 'api-basic')).toMatchObject({
      eligible: false,
      shownWhenDominantOnly: false,
    })
    expect(cellOf(view, 'agent', 'api-basic')?.dominatedBy).toBeUndefined()
  })

  it('조건을 충족하지 않는 칸은 금액 없이 차단 사유를 보여준다', async () => {
    // Act
    const cell = cellOf(await mixOf(), 'agent', 'gpu-rental')

    // Assert
    expect(cell).toMatchObject({
      eligible: false,
      violations: [{ code: 'TIER_INSUFFICIENT', required: 'flagship', offered: 'balanced' }],
    })
    expect(cell?.periods).toBeUndefined()
    expect(cell?.cumulative).toBeUndefined()
  })

  it('선택한 단가 조건의 단가가 없는 칸은 $0이 아니라 미산정이다', async () => {
    // Act
    const cell = cellOf(await mixOf(), 'analysis', 'gpu-instance')

    // Assert
    expect(cell?.periods?.[0]?.cost).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
    })
    expect(cell?.cumulative?.status).toBe('unknown')
    expect(cell?.totalIfSelected?.status).toBe('unknown')
  })

  it('단가 조건을 바꾸면 모든 GPU 임대 대안에 같은 조건을 적용한다', async () => {
    // Act
    const view = await mixOf(syntheticScenario({ pricingCondition: 'on_demand' }))

    // Assert
    expect(cellOf(view, 'analysis', 'gpu-instance')?.cumulative).toEqual(usd('280320'))
    expect(cellOf(view, 'analysis', 'gpu-rental')?.cumulative).toEqual(usd('35040'))
  })

  it('칸의 근거에 수요부터 금액까지의 산식을 순서대로 기록한다', async () => {
    // Act
    const view = await mixOf()

    // Assert
    const formulas = (workloadId: string, optionId: string) =>
      cellOf(view, workloadId, optionId)?.periods?.[0]?.evidence.map((item) => item.formulaId)
    expect(formulas('chat', 'api-basic')).toEqual(['demand.period_tokens', 'api.token_cost'])
    expect(formulas('analysis', 'gpu-rental')).toEqual([
      'demand.period_tokens',
      'capacity.gpu_count',
      'self_host.gpu_rent',
      'shared.token_share_allocation',
    ])
  })

  it('자체 운영 대안의 GPU 수, 요소별 비용, 업무별 배분을 대안 단위로 보여준다', async () => {
    // Act
    const [period] = (await mixOf()).selected.periods

    // Assert
    const gpu = period?.options.find((option) => option.optionId === 'gpu-rental')
    expect(gpu).toMatchObject({
      workloadIds: ['analysis'],
      cost: usd('8760'),
      sharedCost: usd('8760'),
      activeGpus: '1',
    })
    expect(gpu?.components.map((component) => [component.component, component.cost])).toEqual([
      ['compute', usd('8760')],
    ])
    expect(gpu?.allocations).toEqual([{ workloadId: 'analysis', share: '1', cost: usd('8760') }])
    expect(gpu?.sizingEvidence?.formulaId).toBe('capacity.gpu_count')
  })

  it('비교 조건 점검은 선택 조합과 기준안의 대안을 모두 확인한다', async () => {
    // Act
    const { comparability } = await mixOf()

    // Assert
    expect(comparability).toEqual({
      comparable: true,
      optionIds: ['api-basic', 'api-balanced', 'api-flagship', 'gpu-rental'],
      issues: [],
    })
  })

  it('비용 포함 범위가 다른 대안이 있으면 COST_BOUNDARY 문제를 반환한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('100') }],
            }
          : option,
      ),
    })

    // Act
    const { comparability } = await mixOf(syntheticScenario(), release)

    // Assert
    expect(comparability.comparable).toBe(false)
    expect(comparability.issues).toContainEqual({
      code: 'COST_BOUNDARY',
      optionId: 'api-basic',
      missingComponents: ['personnel'],
    })
  })

  it('유효하지 않은 시나리오는 오류 결과를 반환한다', async () => {
    // Arrange
    const useCase = new BuildDeploymentMix({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    })

    // Act
    const result = await useCase.execute(
      syntheticScenario({ selection: { chat: 'api-basic', analysis: 'gpu-rental' } }),
    )

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', issues: [{ path: 'selection.agent', code: 'MISSING' }] },
    })
  })

  it('구매 대안은 기간별로 새로 구매한 GPU 수와 보유 GPU 수를 보여준다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      selection: { chat: 'api-basic', analysis: 'gpu-owned', agent: 'api-flagship' },
    })

    // Act
    const view = await mixOf(scenario, releaseWithPurchaseOption())

    // Assert
    const owned = view.selected.periods.map((period) =>
      period.options.find((option) => option.optionId === 'gpu-owned'),
    )
    expect(
      owned.map((option) => [option?.activeGpus, option?.purchasedGpus, option?.cost]),
    ).toEqual([
      ['8', '8', usd('100000')],
      ['8', '0', usd('0')],
    ])
  })

  it('사용량이 없는 업무가 대안을 선택한 유일한 업무이면 공유 비용 전체를 그 업무에 배분한다', async () => {
    // Arrange
    const scenario = withParticipation(syntheticScenario(), { analysis: { Y1: '0', Y2: '0' } })

    // Act
    const [period] = (await mixOf(scenario)).selected.periods

    // Assert
    const gpu = period?.options.find((option) => option.optionId === 'gpu-rental')
    expect(gpu?.sharedCost).toEqual(usd('0'))
    expect(gpu?.allocations).toEqual([{ workloadId: 'analysis', cost: usd('0') }])
    expect(gpu?.allocationEvidence.formulaId).toBe('shared.sole_workload_allocation')
  })

  it('사용량이 없는 업무 여럿이 같은 대안을 선택하면 공유 비용을 업무 수로 똑같이 나눠, 업무별 셀 누적 금액의 합이 대안의 누적 금액과 같다', async () => {
    // Arrange: chat과 analysis가 gpu-rental을 선택하고 두 업무의 참여율이 0%다. gpu-rental에는 월 $100의 소프트웨어
    // 비용이 있다.
    const scenario = withParticipation(
      syntheticScenario({
        selection: { chat: 'gpu-rental', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
    )

    // Act
    const view = await mixOf(scenario, releaseWithRentalSoftwareFee())

    // Assert: 1년차 소프트웨어 비용 $1,200을 두 업무가 $600씩 부담한다.
    const [period] = view.selected.periods
    const gpu = period?.options.find((option) => option.optionId === 'gpu-rental')
    expect(gpu?.allocations).toEqual([
      { workloadId: 'chat', cost: usd('600') },
      { workloadId: 'analysis', cost: usd('600') },
    ])
    expect(gpu?.allocationEvidence.formulaId).toBe('shared.equal_workload_allocation')
    const rental = view.selected.options.find(({ optionId }) => optionId === 'gpu-rental')
    const cells = ['chat', 'analysis'].map((workloadId) => cellOf(view, workloadId, 'gpu-rental'))
    expect(cells.map((cell) => cell?.cumulative)).toEqual([usd('1200'), usd('1200')])
    expect(rental?.cumulative).toEqual(usd('2400'))
  })

  it('사용량이 없는 기간의 고정비도 그 대안을 단독으로 선택한 업무의 금액에 포함하므로, 셀 누적 금액이 대안의 누적 금액과 같다', async () => {
    // Arrange: analysis만 gpu-rental을 선택하고 1년차 참여율이 0%다. gpu-rental에는 월 $100의 소프트웨어 비용이 있다.
    const scenario = withParticipation(syntheticScenario(), { analysis: { Y1: '0', Y2: '0.2' } })

    // Act
    const view = await mixOf(scenario, releaseWithRentalSoftwareFee())

    // Assert: 1년차 금액은 소프트웨어 비용 12개월분이다.
    const cell = cellOf(view, 'analysis', 'gpu-rental')
    const rental = view.selected.options.find(({ optionId }) => optionId === 'gpu-rental')
    expect(cell?.periods?.map(({ cost }) => cost)[0]).toEqual(usd('1200'))
    expect(cell?.cumulative).toEqual(rental?.cumulative)
  })

  it('API 대안은 업무별 토큰 비용을 직접 비용으로 보여준다', async () => {
    // Act
    const [period] = (await mixOf()).selected.periods

    // Assert
    const api = period?.options.find((option) => option.optionId === 'api-basic')
    expect(
      api?.directCosts.map((cost) => [cost.workloadId, cost.cost, cost.evidence.formulaId]),
    ).toEqual([['chat', usd('3600'), 'api.token_cost']])
    expect(api?.sharedCost.status).toBe('not_applicable')
  })

  it('선택한 대안마다 모든 기간의 누적 금액과 담당 업무를 반환한다', async () => {
    // Act
    const { selected } = await mixOf()

    // Assert
    expect(selected.options).toEqual([
      { optionId: 'api-basic', workloadIds: ['chat'], cumulative: usd('10800') },
      { optionId: 'api-flagship', workloadIds: ['agent'], cumulative: usd('7200') },
      { optionId: 'gpu-rental', workloadIds: ['analysis'], cumulative: usd('17520') },
    ])
  })
})

describe('BuildDeploymentMix 좌석형 대안', () => {
  it('좌석형 칸은 업무 사용자 수로 산정한 좌석 비용을 보여주고, 자동 실행 업무의 칸은 차단한다', async () => {
    // Act
    const view = await mixOf(syntheticScenario(), releaseWithSeatOption())

    // Assert: chat 사용자는 1년차 500명, 2년차 1,000명이고 연 결제 좌석 단가는 $25다.
    expect(cellOf(view, 'chat', 'seat-team')).toMatchObject({
      eligible: true,
      periods: [
        { periodId: 'Y1', cost: usd('150000') },
        { periodId: 'Y2', cost: usd('300000') },
      ],
      cumulative: usd('450000'),
    })
    expect(cellOf(view, 'agent', 'seat-team')).toMatchObject({
      eligible: false,
      violations: [
        { code: 'USAGE_MODE_UNSUPPORTED', required: 'automated', offered: 'interactive' },
      ],
    })
  })

  it('좌석형 대안을 선택하면 좌석 수와 좌석 비용 근거를 보여주고, 사용자 수 비중으로 배분한다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      selection: { chat: 'seat-team', analysis: 'seat-team', agent: 'api-flagship' },
    })

    // Act
    const view = await mixOf(scenario, releaseWithSeatOption())

    // Assert: 1년차 좌석은 chat 500명 + analysis 200명 = 700석이다.
    const seat = view.selected.periods[0]?.options.find(({ optionId }) => optionId === 'seat-team')
    expect(seat).toMatchObject({
      seats: '700',
      cost: usd('210000'),
      allocations: [
        { workloadId: 'chat', cost: usd('150000') },
        { workloadId: 'analysis', cost: usd('60000') },
      ],
    })
    expect(seat?.allocationEvidence.formulaId).toBe('shared.user_share_allocation')
    expect(
      cellOf(view, 'chat', 'seat-team')?.periods?.[0]?.evidence.map(({ formulaId }) => formulaId),
    ).toEqual(['demand.period_tokens', 'seat.subscription_cost', 'shared.user_share_allocation'])
  })

  it('좌석형 칸은 사용량 한도를 확인 필요 조건으로 표시하고, 모든 조건을 확인한 칸보다 우위로 판정하지 않는다', async () => {
    // Arrange: chat 사용자 수가 기간 직원 수와 같아 좌석 수가 직원 수 상한에 도달한다. 따라서 analysis에 좌석형
    // 대안을 추가로 선택해도 좌석 비용이 늘지 않고, 좌석형 칸의 선택 시 합계가 analysis의 다른 칸보다 낮다.
    const scenario = withParticipation(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      { chat: { Y1: '1', Y2: '1' } },
    )

    // Act
    const view = await mixOf(scenario, releaseWithSeatOption())

    // Assert
    expect(cellOf(view, 'analysis', 'seat-team')).toMatchObject({
      eligible: true,
      unconfirmed: [{ code: 'SEAT_USAGE_LIMIT' }],
    })
    expect(view.cells.filter(({ dominatedBy }) => dominatedBy === 'seat-team')).toEqual([])
    expect(cellOf(view, 'analysis', 'api-flagship')?.shownWhenDominantOnly).toBe(true)
  })

  it('응답 속도 목표가 있는 업무에서도 좌석형 칸은 응답 속도만 확인하지 못한 칸보다 우위로 판정하지 않는다', async () => {
    // Arrange: analysis에 응답 속도 목표를 입력하면 API 칸은 응답 속도를, 좌석형 칸은 응답 속도와 사용량 한도를
    // 확인하지 못한다.
    const scenario = withWorkload(
      withParticipation(
        syntheticScenario({
          selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
        }),
        { chat: { Y1: '1', Y2: '1' } },
      ),
      'analysis',
      { responseTarget: RESPONSE_TARGET_50 },
    )

    // Act
    const view = await mixOf(scenario, releaseWithSeatOption())

    // Assert
    expect(cellOf(view, 'analysis', 'seat-team')?.unconfirmed.map(({ code }) => code)).toEqual([
      'RESPONSE_SPEED_UNCONFIRMED',
      'SEAT_USAGE_LIMIT',
    ])
    expect(cellOf(view, 'analysis', 'api-flagship')?.unconfirmed.map(({ code }) => code)).toEqual([
      'RESPONSE_SPEED_UNCONFIRMED',
    ])
    expect(view.cells.filter(({ dominatedBy }) => dominatedBy === 'seat-team')).toEqual([])
    expect(cellOf(view, 'analysis', 'api-flagship')?.shownWhenDominantOnly).toBe(true)
  })
})

describe('BuildDeploymentMix 응답 속도 조건', () => {
  it('응답 속도 목표보다 느린 대안은 차단하고, 응답 속도를 확인하지 못한 대안은 확인 필요로 표시한다', async () => {
    // Act
    const view = await mixOf(
      withWorkload(syntheticScenario({ throughput: measuredCurve('40') }), 'chat', {
        responseTarget: RESPONSE_TARGET_50,
      }),
    )

    // Assert
    expect(cellOf(view, 'chat', 'gpu-rental')).toMatchObject({
      eligible: false,
      violations: [{ code: 'RESPONSE_SPEED_INSUFFICIENT', required: '50', offered: '40' }],
      unconfirmed: [],
    })
    expect(cellOf(view, 'chat', 'api-basic')).toMatchObject({
      eligible: true,
      unconfirmed: [{ code: 'RESPONSE_SPEED_UNCONFIRMED', required: '50' }],
    })
    expect(cellOf(view, 'analysis', 'api-balanced')?.unconfirmed).toEqual([])
  })

  it('응답 속도를 확인하지 못한 API 칸은 목표 충족을 확인한 GPU 칸보다 우위로 판정하지 않는다', async () => {
    // Act: 목표는 출력 400토큰 ÷ 10초 = 사용자당 초당 40토큰이고, 곡선의 최대 응답 속도는 40이다.
    const view = await mixOf(
      withWorkload(syntheticScenario({ throughput: measuredCurve('40') }), 'chat', {
        responseTarget: { outputTokens: '400', completionSeconds: '10' },
      }),
    )

    // Assert
    expect(cellOf(view, 'chat', 'gpu-rental')).toMatchObject({
      eligible: true,
      unconfirmed: [],
      shownWhenDominantOnly: true,
    })
    expect(cellOf(view, 'chat', 'gpu-rental')?.dominatedBy).toBeUndefined()
    expect(cellOf(view, 'chat', 'api-balanced')?.unconfirmed).toEqual([
      { code: 'RESPONSE_SPEED_UNCONFIRMED', required: '40' },
    ])
  })

  it('응답 속도 목표가 있는 업무의 GPU 수는 목표 응답 속도의 처리량으로 산정한다', async () => {
    // Act: 목표 20은 10과 30의 중간이므로 처리량은 1.0B와 0.2B의 중간인 0.6B다.
    const view = await mixOf(
      withWorkload(syntheticScenario({ throughput: measuredCurve('30') }), 'analysis', {
        responseTarget: { outputTokens: '200', completionSeconds: '10' },
      }),
    )

    // Assert
    const sizing = cellOf(view, 'analysis', 'gpu-rental')?.periods?.[0]?.evidence.find(
      ({ formulaId }) => formulaId === 'capacity.gpu_count_by_response_speed',
    )
    expect(sizing?.inputs.find(({ name }) => name === 'throughputPerGpu:analysis')?.value).toBe(
      '600000000',
    )
  })
})

describe('BuildDeploymentMix 하드웨어 대안', () => {
  async function hardwareMixOf(scenario = hardwareScenario()): Promise<MixViewDto> {
    const useCase = new BuildDeploymentMix({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    })
    const result = await useCase.execute(scenario)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value
  }

  it('하드웨어 대안의 칸은 업무별 측정 곡선으로 GPU 수를 산정하고, 입력한 가격으로 임대 비용을 계산한다', async () => {
    // Act: 운영점 30의 처리량은 1,360토큰/초이므로, GPU 1개로 월 1억 토큰을 처리하고, 연 $4 × 730시간 × 12개월이다.
    const view = await hardwareMixOf()

    // Assert
    expect(cellOf(view, 'analysis', 'hw-b200')).toMatchObject({
      eligible: true,
      selected: false,
      cumulative: usd('70080'),
      totalIfSelected: usd('88080'),
      deltaIfSelected: usd('52560'),
    })
    expect(
      cellOf(view, 'analysis', 'hw-b200')?.periods?.[0]?.evidence.map(({ formulaId }) => formulaId),
    ).toEqual([
      'demand.period_tokens',
      'capacity.gpu_count_by_workload_curve',
      'self_host.gpu_rent',
      'shared.token_share_allocation',
    ])
  })

  it('하드웨어 대안의 품질 등급보다 높은 등급을 요구하는 업무의 칸은 차단한다', async () => {
    // Act
    const view = await hardwareMixOf()

    // Assert
    expect(cellOf(view, 'agent', 'hw-b200')).toMatchObject({ eligible: false })
  })

  it('측정 곡선을 적용하지 않은 업무의 칸은 금액 없이 차단한다', async () => {
    // Arrange
    const scenario = hardwareScenario([
      hardwareOptionInput({
        workloads: { analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' } },
      }),
    ])

    // Act
    const view = await hardwareMixOf(scenario)

    // Assert
    expect(cellOf(view, 'chat', 'hw-b200')).toMatchObject({
      eligible: false,
      violations: [{ code: 'WORKLOAD_CURVE_MISSING', required: 'chat', offered: 'analysis' }],
    })
    expect(cellOf(view, 'chat', 'hw-b200')).not.toHaveProperty('cumulative')
  })

  it('하드웨어 대안을 선택한 업무는 조합 합계와 대안별 GPU 수에 포함한다', async () => {
    // Act
    const view = await hardwareMixOf(
      hardwareScenario(undefined, {
        selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(view.selected.cumulative).toEqual(usd('88080'))
    expect(
      view.selected.periods[0]?.options.find(({ optionId }) => optionId === 'hw-b200'),
    ).toMatchObject({ workloadIds: ['analysis'], cost: usd('35040'), activeGpus: '1' })
  })
})

describe('BuildDeploymentMix 표시 통화', () => {
  it('원화로 표시하면 합계, 차이, 칸 금액, 대안별 기간 비용을 모두 같은 환율로 환산한다', async () => {
    // Act
    const [inUsd, inKrw] = await Promise.all([
      mixOf(),
      mixOf(syntheticScenario({ displayCurrency: 'KRW' })),
    ])

    // Assert
    expect(withoutRecord(inKrw)).toEqual(withoutRecord(convertedToKrw(inUsd)))
    expect(inKrw.difference).toEqual({
      status: 'calculated',
      value: {
        amount: '21372000',
        currency: 'KRW',
        original: { amount: '16440', currency: 'USD' },
      },
    })
  })

  it('칸 금액의 근거는 계산 통화(USD)로 유지한다', async () => {
    // Act
    const view = await mixOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    const units = view.cells.flatMap((cell) =>
      (cell.periods ?? []).flatMap((period) =>
        period.evidence.flatMap((evidence) => evidence.inputs.map(({ unit }) => unit)),
      ),
    )
    expect(units).toContain('USD')
    expect(units).not.toContain('KRW')
  })
})
