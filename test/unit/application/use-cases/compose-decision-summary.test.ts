import { describe, expect, it } from 'vitest'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import {
  convertedToKrw,
  FakeHasher,
  FakeReferenceDataRepository,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  throughputSensitiveRelease,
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
import { PARITY_SCENARIOS } from '../../../support/scenarios'
import { d } from '../../../support/values'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

/**
 * 요약을 계산한다. 가격 검증 여부가 결론 상태를 바꾸므로, 가격 검증을 시험하지 않는 사례는 검증 완료 릴리스로 계산한다.
 */
async function summaryOf(
  scenario = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
  verification: ScopedRelease['verification'] = 'verified',
): Promise<DecisionSummaryDto> {
  const useCase = new ComposeDecisionSummary({
    referenceData: new FakeReferenceDataRepository({ ...release, verification }),
    hasher: new FakeHasher(),
  })
  const result = await useCase.execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

describe('ComposeDecisionSummary', () => {
  it('결론 표시 조건을 충족하면 세 질문 모두 선택 조합의 결론을 구성한다', async () => {
    // Act
    const summary = await summaryOf()

    // Assert
    expect(
      summary.statements.map((statement) => [statement.questionType, statement.status]),
    ).toEqual([
      ['budget', 'recommend'],
      ['deployment_mix', 'recommend'],
      ['savings', 'recommend'],
    ])
    expect(summary.statements[1]?.recommendation).toEqual({
      selection: [
        { workloadId: 'chat', optionId: 'api-basic' },
        { workloadId: 'analysis', optionId: 'gpu-rental' },
        { workloadId: 'agent', optionId: 'api-flagship' },
      ],
      total: { amount: '35520', currency: 'USD' },
      baseline: { difference: { amount: '16440', currency: 'USD' }, changeRate: '0.861635220126' },
    })
  })

  it('가격을 검증하지 않은 기준정보이면, 질문 3개의 결론이 조건부이고, 가격 검증 사유를 첫 사유로 반환한다', async () => {
    // Act
    const summary = await summaryOf(syntheticScenario(), syntheticRelease(), 'unverified')

    // Assert
    expect(summary.statements.map(({ status, reasons }) => [status, reasons[0]])).toEqual([
      ['conditional', { code: 'PRICE_UNVERIFIED', subjects: ['synthetic-release'] }],
      ['conditional', { code: 'PRICE_UNVERIFIED', subjects: ['synthetic-release'] }],
      ['conditional', { code: 'PRICE_UNVERIFIED', subjects: ['synthetic-release'] }],
    ])
    expect(summary.statements[1]?.recommendation?.total).toEqual({
      amount: '35520',
      currency: 'USD',
    })
  })

  it('현재 워크북 릴리스의 결론 3개는 모두 가격 검증 사유를 가진다', async () => {
    // Arrange
    const input = PARITY_SCENARIOS.find(([label]) => label === '전사 기본')?.[1]
    if (input === undefined) throw new Error('기본 시나리오를 찾을 수 없다.')
    const useCase = new ComposeDecisionSummary({
      referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
      hasher: new Sha256Hasher(),
    })

    // Act
    const result = await useCase.execute(input)

    // Assert
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    expect(
      result.value.statements.map(({ reasons }) =>
        reasons.some(({ code }) => code === 'PRICE_UNVERIFIED'),
      ),
    ).toEqual([true, true, true])
  })

  it('응답 속도 목표가 있는 업무의 선택 대안이 응답 속도를 확인하지 못했으면 조건부 결론과 사유를 반환한다', async () => {
    // Act
    const summary = await summaryOf(
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(summary.statements.map((statement) => statement.status)).toEqual([
      'conditional',
      'conditional',
      'conditional',
    ])
    expect(summary.statements[0]?.reasons).toEqual([
      { code: 'RESPONSE_SPEED_UNCONFIRMED', subjects: ['chat'] },
    ])
  })

  it('좌석형 대안을 선택하면 사용량 한도 조건을 붙인 조건부 결론과 사유를 반환한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      releaseWithSeatOption(),
    )

    // Assert
    expect(summary.statements.map((statement) => statement.status)).toEqual([
      'conditional',
      'conditional',
      'conditional',
    ])
    expect(summary.statements[0]?.reasons).toContainEqual({
      code: 'SEAT_USAGE_LIMIT',
      subjects: ['seat-team'],
    })
    // 좌석형 대안의 사용량 한도 확인 필요 조건은 응답 속도 확인 필요 사유로 세지 않는다.
    expect(
      summary.statements.flatMap(({ reasons }) => reasons.map(({ code }) => code)),
    ).not.toContain('RESPONSE_SPEED_UNCONFIRMED')
  })

  it('예산과 절감 질문에 필요한 기간별 금액과 기준안 대비 차이를 반환한다', async () => {
    // Act
    const { budget, savings } = await summaryOf()

    // Assert
    expect(
      budget.periods.map((period) => [period.periodId, period.total, period.cumulative]),
    ).toEqual([
      ['Y1', usd('14760'), usd('14760')],
      ['Y2', usd('20760'), usd('35520')],
    ])
    expect(savings).toEqual({
      baseline: { kind: 'custom', optionIds: ['api-basic', 'api-balanced', 'api-flagship'] },
      baselineCumulative: usd('19080'),
      difference: usd('16440'),
      changeRate: { status: 'calculated', value: '0.861635220126' },
    })
  })

  it('품질 조건을 설정하지 않은 업무가 있으면 권장 조합 없이 비교 결과와 사유를 반환한다', async () => {
    // Act
    const summary = await summaryOf(
      withWorkload(syntheticScenario(), 'chat', { requiredTier: null }),
    )

    // Assert
    expect(summary.workloadsWithoutQualityCondition).toEqual(['chat'])
    for (const statement of summary.statements) {
      expect(statement.status).toBe('comparison_only')
      expect(statement.recommendation).toBeUndefined()
      expect(statement.reasons).toEqual([{ code: 'QUALITY_CONDITION_MISSING', subjects: ['chat'] }])
    }
  })

  it('선택한 조합의 비용이 미산정이면 미산정 업무를 사유로 반환한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(summary.statements[1]?.status).toBe('comparison_only')
    expect(summary.statements[1]?.reasons).toEqual([
      { code: 'INCOMPLETE_COST', subjects: ['analysis'] },
    ])
  })

  it('비용 포함 범위가 다른 대안을 비교하면 비교 조건 문제 코드를 사유로 반환한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('10') }],
            }
          : option,
      ),
    })

    // Act
    const summary = await summaryOf(syntheticScenario(), release)

    // Assert
    expect(summary.comparability.comparable).toBe(false)
    expect(summary.statements[1]?.reasons).toEqual([
      { code: 'NOT_COMPARABLE', subjects: ['COST_BOUNDARY'] },
    ])
  })

  it('추정 처리량에 따라 선택 조합과 기준안의 우열이 바뀌면 조건부 결론과 처리량 조건을 반환한다', async () => {
    // Act
    const summary = await summaryOf(syntheticScenario(), throughputSensitiveRelease())

    // Assert
    const statement = summary.statements[1]
    expect(statement?.status).toBe('conditional')
    expect(statement?.reasons).toEqual([{ code: 'ESTIMATED_THROUGHPUT', subjects: ['gpu-rental'] }])
    expect(statement?.conditions).toEqual([
      { code: 'THROUGHPUT_BELOW', subjectId: 'gpu-rental', value: '13000000' },
    ])
    expect(
      summary.assumptions.find((item) => item.assumptionId === 'gpu-throughput'),
    ).toMatchObject({
      changesDecision: true,
      low: { preferred: 'baseline' },
      base: { preferred: 'baseline' },
      high: { preferred: 'selection' },
    })
  })

  it('확인이 필요한 가정을 변화 폭이 큰 순서로 반환한다', async () => {
    // Act
    const { assumptions } = await summaryOf()

    // Assert
    expect(
      assumptions.map((item) => [item.assumptionId, item.swing, item.changesDecision]),
    ).toEqual([
      ['employee-growth', usd('18000'), false],
      ['gpu-throughput', usd('0'), false],
    ])
    expect(assumptions[0]).toMatchObject({
      label: '직원 수',
      low: { total: usd('26520'), preferred: 'baseline' },
      high: { total: usd('44520'), preferred: 'baseline' },
    })
  })

  it('자체 운영이 API보다 저렴해지는 GPU 처리량을 운영 고정비를 포함해 계산한다', async () => {
    // Act
    const { tippingPoint } = await summaryOf()

    // Assert
    expect(tippingPoint).toMatchObject({
      selfHostOptionId: 'gpu-rental',
      apiOptionId: 'api-balanced',
      periodId: 'Y2',
      monthlyTokens: '500000000',
      operatingCostPerMonth: usd('1000'),
      throughput: { tokensPerGpuPerMonth: '1000000000', source: 'estimated' },
      result: { status: 'not_found', reasonCode: 'FIXED_COST_EXCEEDS' },
    })
  })

  it('결론 항목에는 금지 표현이 없다', async () => {
    // Act
    const serialized = JSON.stringify(await summaryOf())

    // Assert
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
  })

  it('필요 예산은 선택 조합의 금액이 추정 처리량에 따라 달라지면 조건 없이 조건부 결론이다', async () => {
    // Act
    const [budget] = (await summaryOf(syntheticScenario(), throughputSensitiveRelease())).statements

    // Assert
    expect(budget).toMatchObject({
      questionType: 'budget',
      status: 'conditional',
      reasons: [{ code: 'ESTIMATED_THROUGHPUT', subjects: ['gpu-rental'] }],
      conditions: [],
    })
    expect(budget?.recommendation?.baseline).toBeUndefined()
  })

  it('기준 처리량의 우열이 높은 처리량과 같으면 처리량 하한 조건을 반환한다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '15000000', source: 'estimated' },
    })

    // Act
    const summary = await summaryOf(scenario, throughputSensitiveRelease())

    // Assert
    expect(summary.statements[1]?.conditions).toEqual([
      { code: 'THROUGHPUT_AT_LEAST', subjectId: 'gpu-rental', value: '13000000' },
    ])
  })

  it('탐색 단위의 배수가 가정 범위에 없으면 처리량 조건 없이 조건부 결론을 반환한다', async () => {
    // Arrange
    const base = throughputSensitiveRelease()
    const release = syntheticRelease({
      ...base,
      defaults: {
        ...base.defaults,
        crossover: { ...base.defaults.crossover, thresholdStep: d('1000000000') },
      },
    })

    // Act
    const statement = (await summaryOf(syntheticScenario(), release)).statements[1]

    // Assert
    expect(statement).toMatchObject({ status: 'conditional', conditions: [] })
  })

  it('처리량이 측정값이면 처리량 가정이 우열을 바꿔도 조건 없이 결론을 구성한다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '10000000', source: 'measured', sourceRef: 'bench.csv' },
    })

    // Act
    const summary = await summaryOf(scenario, throughputSensitiveRelease())

    // Assert
    expect(summary.statements.map((statement) => statement.status)).toEqual([
      'recommend',
      'recommend',
      'recommend',
    ])
  })

  it('가정 범위가 없으면 확인할 가정 없이 결론을 구성한다', async () => {
    // Act
    const summary = await summaryOf(syntheticScenario(), syntheticRelease({ assumptionRanges: [] }))

    // Assert
    expect(summary.assumptions).toEqual([])
    expect(summary.statements[1]?.status).toBe('recommend')
  })

  it('기준안의 비용이 미산정이면 필요 예산만 결론을 구성한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({
        baselineSelection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(summary.statements.map((statement) => [statement.status, statement.reasons])).toEqual([
      ['recommend', []],
      ['comparison_only', [{ code: 'INCOMPLETE_COST', subjects: ['analysis'] }]],
      ['comparison_only', [{ code: 'INCOMPLETE_COST', subjects: ['analysis'] }]],
    ])
  })

  it('기준안 누적 금액이 0이면 증감률 없이 차이만 반환하고 전환 조건을 생략한다', async () => {
    // Arrange
    const none = { Y1: '0', Y2: '0' }
    const scenario = withParticipation(syntheticScenario(), {
      chat: none,
      analysis: none,
      agent: none,
    })

    // Act
    const summary = await summaryOf(scenario)

    // Assert
    expect(summary.statements[1]?.recommendation?.baseline).toEqual({
      difference: { amount: '0', currency: 'USD' },
    })
    expect(summary.savings.changeRate).toEqual({
      status: 'not_applicable',
      reasonCode: 'ZERO_BASELINE',
    })
    expect(summary.tippingPoint).toBeUndefined()
  })

  it('분석할 수 있는 GPU 임대 대안이 없으면 전환 조건을 생략한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      defaults: {
        ...base.defaults,
        crossover: { ...base.defaults.crossover, selfHostOptionId: 'api-basic' },
      },
    })
    const scenario = syntheticScenario({ selection: base.defaults.baselineSelection })

    // Act & Assert
    expect((await summaryOf(scenario, release)).tippingPoint).toBeUndefined()
  })

  it('처리량이 허용 최솟값이어도 가정 범위를 계산한다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '1', source: 'estimated' },
    })

    // Act
    const summary = await summaryOf(scenario)

    // Assert
    expect(summary.assumptions.map((item) => item.assumptionId)).toContain('gpu-throughput')
  })

  it('처리량 하한 조건은 기준 처리량보다 크게 표시하지 않는다', async () => {
    // Arrange: 탐색 단위(4M)의 배수 중 선택 조합이 저렴해지는 최소 처리량은 16M이지만 기준 처리량은 15M이다.
    const base = throughputSensitiveRelease()
    const release = syntheticRelease({
      ...base,
      defaults: {
        ...base.defaults,
        crossover: { ...base.defaults.crossover, thresholdStep: d('4000000') },
      },
    })
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '15000000', source: 'estimated' },
    })

    // Act
    const summary = await summaryOf(scenario, release)

    // Assert
    expect(summary.statements[1]?.conditions).toEqual([
      { code: 'THROUGHPUT_AT_LEAST', subjectId: 'gpu-rental', value: '15000000' },
    ])
  })
})

/**
 * 합성 기준정보의 선택 조합 비용은 1년차 $14,760, 2년차 $20,760, 누적 $35,520이다.
 * 사용자·월은 1,000명 × 12개월과 2,000명 × 12개월이고, 월 요청 수는 1년차 122,000건, 2년차 244,000건이다.
 */
describe('ComposeDecisionSummary 하드웨어 대안', () => {
  /** analysis 업무(요청당 2,000/500토큰)에 1k/1k 측정 곡선의 B200 대안을 선택한 시나리오다. */
  const hardwareSelected = (): ScenarioInput =>
    hardwareScenario(undefined, {
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })

  async function hardwareSummaryOf(scenario: ScenarioInput): Promise<DecisionSummaryDto> {
    const useCase = new ComposeDecisionSummary({
      referenceData: new FakeReferenceDataRepository({
        ...syntheticRelease(),
        verification: 'verified',
      }),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    })
    const result = await useCase.execute(scenario)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value
  }

  it('근사 곡선의 하드웨어 대안을 선택하면, 질문 3개의 결론이 조건부이고, 추정 처리량 사유와 구분해 근사 처리량 사유로 표시한다', async () => {
    // Act
    const summary = await hardwareSummaryOf(hardwareSelected())

    // Assert
    expect(summary.statements.map(({ status }) => status)).toEqual([
      'conditional',
      'conditional',
      'conditional',
    ])
    for (const statement of summary.statements) {
      expect(statement.reasons).toContainEqual({
        code: 'THROUGHPUT_APPROXIMATED',
        subjects: ['hw-b200'],
      })
      expect(statement.reasons.map(({ code }) => code)).not.toContain('ESTIMATED_THROUGHPUT')
      expect(statement.conditions).toEqual([])
    }
  })

  /**
   * 2년차 직원 200,000명의 시나리오다. chat(월 400억 토큰)과 analysis(월 100억 토큰)의 사용량은 월 500억 토큰이고,
   * 같은 등급(balanced) API의 월 비용은 $36,000이다. B200 대안은 GPU당 월 2,680,560,000토큰이므로, GPU 19개가
   * 필요하다. 시간당 $4이면, 월 $55,480, $1이면, 월 $13,870이고, 운영 고정비 월 $1,000을 더한다.
   */
  const largeUsage = (options = [hardwareOptionInput(), lowPriceOption()]): ScenarioInput =>
    hardwareScenario(options, {
      periods: [
        { periodId: 'Y1', employees: '1000' },
        { periodId: 'Y2', employees: '200000' },
      ],
    })

  function lowPriceOption() {
    return hardwareOptionInput({
      optionId: 'hw-b200-low',
      price: { hourlyPerGpu: '1', source: 'org_quote', pricingCondition: 'on_demand' },
    })
  }

  const money = (amount: string) => ({ amount, currency: 'USD' })

  it('결론이 달라지는 조건은 하드웨어 대안마다 입력한 가격의 처리량 임계값과 측정 곡선 기준 충족 여부를 반환한다', async () => {
    // Act
    const summary = await hardwareSummaryOf(largeUsage())

    // Assert
    const common = {
      apiOptionId: 'api-balanced',
      periodId: 'Y2',
      monthlyTokens: '50000000000',
      measured: { tokensPerGpuPerMonth: '2680560000', approximated: true },
      apiCost: usd('36000'),
      operatingCostPerMonth: usd('1000'),
    }
    expect(summary.hardwareTippingPoints).toEqual([
      {
        optionId: 'hw-b200',
        ...common,
        selfHostCost: usd('56480'),
        status: 'not_met',
        result: {
          status: 'found',
          tokensPerGpuPerMonth: '4600000000',
          selfHostCost: money('33120'),
          apiCost: money('36000'),
        },
      },
      {
        optionId: 'hw-b200-low',
        ...common,
        selfHostCost: usd('14870'),
        status: 'met',
        result: {
          status: 'found',
          tokensPerGpuPerMonth: '1100000000',
          selfHostCost: money('34580'),
          apiCost: money('36000'),
        },
      },
    ])
  })

  it('측정 범위 밖 운영점이 있어 측정 곡선의 월 비용을 산정하지 못한 하드웨어 대안은 충족 여부가 미확인이다', async () => {
    // Arrange
    const outOfRange = hardwareOptionInput({
      workloads: {
        chat: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '95' },
        analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' },
      },
    })

    // Act
    const summary = await hardwareSummaryOf(largeUsage([outOfRange]))

    // Assert
    const [tipping] = summary.hardwareTippingPoints ?? []
    expect(tipping).toMatchObject({
      optionId: 'hw-b200',
      status: 'unknown',
      selfHostCost: { status: 'unknown', reasonCode: 'RESPONSE_SPEED_UNSUPPORTED' },
      result: { status: 'found', tokensPerGpuPerMonth: '4600000000' },
    })
    expect(tipping).not.toHaveProperty('measured')
  })

  it('하드웨어 대안이 없는 시나리오의 요약에는 하드웨어별 전환 조건이 없다', async () => {
    // Act
    const summary = await summaryOf()

    // Assert
    expect(summary).not.toHaveProperty('hardwareTippingPoints')
  })

  it('업무 길이와 측정 길이가 같은 곡선의 하드웨어 대안은 근사 처리량 사유가 없다', async () => {
    // Act
    const summary = await hardwareSummaryOf(
      withWorkload(hardwareSelected(), 'analysis', {
        demand: { inputTokensPerRequest: '1024', outputTokensPerRequest: '1024' },
      }),
    )

    // Assert
    for (const statement of summary.statements) {
      expect(statement.reasons.map(({ code }) => code)).not.toContain('THROUGHPUT_APPROXIMATED')
    }
  })
})

describe('ComposeDecisionSummary 핵심 지표', () => {
  const quotient = (dividend: string, divisor: string) =>
    d(dividend).dividedBy(d(divisor)).toString()

  it('기간마다 사용자 1인당 월 비용과 요청 1건당 비용을 계산한다', async () => {
    // Act
    const summary = await summaryOf()

    // Assert
    const [first, second] = summary.budget.periods
    expect(first?.costPerUserPerMonth.cost).toEqual(usd('1.23'))
    expect(second?.costPerUserPerMonth.cost).toEqual(usd('0.865'))
    expect(first?.costPerRequest.cost).toEqual(usd(quotient('14760', '1464000')))
    expect(first?.costPerRequest.evidence.inputs).toEqual([
      { name: 'total', value: '14760', unit: 'USD' },
      { name: 'requests', value: '1464000', unit: 'requests' },
    ])
  })

  it('핵심 지표의 단위 비용은 누적 비용을 사용자·월과 요청 수의 전체 합계로 나눈다', async () => {
    // Act
    const summary = await summaryOf()

    // Assert
    expect(summary.kpis.costPerUserPerMonth.cost).toEqual(usd(quotient('35520', '36000')))
    expect(summary.kpis.costPerRequest.cost).toEqual(usd(quotient('35520', '4392000')))
    expect(summary.kpis.costPerUserPerMonth.evidence).toMatchObject({
      formulaId: 'unit.monthly_cost_per_user',
      inputs: [
        { name: 'total', value: '35520', unit: 'USD' },
        { name: 'userMonths', value: '36000', unit: 'user-months' },
      ],
    })
  })

  it('예산이 없으면 예산 대비 차이를 생략한다', async () => {
    // Act
    const summary = await summaryOf()

    // Assert
    expect(summary.kpis.budgetVariance).toBeUndefined()
    expect(summary.budget.periods.map((period) => period.budgetVariance)).toEqual([
      undefined,
      undefined,
    ])
  })

  it('총액 예산을 입력하면 누적 전망과 예산의 차이와 비율을 계산한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Assert
    expect(summary.kpis.budgetVariance).toMatchObject({
      mode: 'total',
      budget: { amount: '40000', currency: 'USD' },
      forecast: usd('35520'),
      variance: usd('-4480'),
      varianceRate: { status: 'calculated', value: '-0.112' },
      evidence: { formulaId: 'budget.variance' },
    })
    expect(summary.budget.periods.map((period) => period.budgetVariance)).toEqual([
      undefined,
      undefined,
    ])
  })

  it('기간별 예산을 입력하면 기간마다 차이를 계산하고, 누적 전망은 예산 합계와 비교한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({
        budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
      }),
    )

    // Assert
    const [first, second] = summary.budget.periods
    expect(first?.budgetVariance).toMatchObject({
      budget: { amount: '15000', currency: 'USD' },
      variance: usd('-240'),
      varianceRate: { status: 'calculated', value: '-0.016' },
    })
    expect(second?.budgetVariance).toMatchObject({
      variance: usd('760'),
      varianceRate: { status: 'calculated', value: '0.038' },
    })
    expect(summary.kpis.budgetVariance).toMatchObject({
      mode: 'periods',
      budget: { amount: '35000', currency: 'USD' },
      variance: usd('520'),
    })
  })
})

describe('ComposeDecisionSummary 표시 통화', () => {
  const krw = (amount: string, original: string) => ({
    status: 'calculated',
    value: { amount, currency: 'KRW', original: { amount: original, currency: 'USD' } },
  })

  it('원화로 표시하면 결과 금액을 환율로 환산하고, 환산 전 금액을 함께 반환한다', async () => {
    // Act
    const summary = await summaryOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(summary.budget.periods.map((period) => period.total)).toEqual([
      krw('19188000', '14760'),
      krw('26988000', '20760'),
    ])
    expect(summary.budget.cumulative).toEqual(krw('46176000', '35520'))
    expect(summary.savings).toMatchObject({
      difference: krw('21372000', '16440'),
      changeRate: { status: 'calculated', value: '0.861635220126' },
    })
    expect(summary.statements[1]?.recommendation?.total).toEqual({
      amount: '46176000',
      currency: 'KRW',
      original: { amount: '35520', currency: 'USD' },
    })
  })

  it('원화 결과는 USD 결과의 모든 금액을 같은 환율로 환산한 값과 같다', async () => {
    // Arrange: 기간별 예산과 전환 조건을 포함한 시나리오다.
    const scenario = syntheticScenario({
      budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
    })

    // Act
    const [inUsd, inKrw] = await Promise.all([
      summaryOf(scenario),
      summaryOf({ ...scenario, displayCurrency: 'KRW' }),
    ])

    // Assert
    expect(withoutRecord(inKrw)).toEqual(withoutRecord(convertedToKrw(inUsd)))
  })

  it('근거의 입력값은 계산 통화(USD)로 유지하고, 환산 근거는 계산 기록에 한 번 기록한다', async () => {
    // Act
    const summary = await summaryOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(summary.kpis.costPerUserPerMonth.evidence.inputs[0]).toEqual({
      name: 'total',
      value: '35520',
      unit: 'USD',
    })
    expect(summary.record.conversion).toMatchObject({ formulaId: 'currency.conversion' })
  })

  it('예산 대비 차이는 예산 금액도 표시 통화로 환산해, 전망과 같은 통화로 비교한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({
        displayCurrency: 'KRW',
        budget: { mode: 'total', currency: 'USD', total: '40000' },
      }),
    )

    // Assert
    expect(summary.kpis.budgetVariance).toMatchObject({
      budget: {
        amount: '52000000',
        currency: 'KRW',
        original: { amount: '40000', currency: 'USD' },
      },
      forecast: krw('46176000', '35520'),
      variance: krw('-5824000', '-4480'),
      varianceRate: { status: 'calculated', value: '-0.112' },
    })
  })

  it('사용자가 입력한 환율을 적용한다', async () => {
    // Act
    const summary = await summaryOf(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )

    // Assert
    expect(summary.budget.cumulative).toEqual(krw('49728000', '35520'))
  })
})

describe('ComposeDecisionSummary 기준안 이름', () => {
  it('업무마다 기준안 대안이 다르면, 지정한 기준안(custom)이고, 대안 ID를 업무 순서로 반환한다', async () => {
    // Act
    const { savings } = await summaryOf()

    // Assert
    expect(savings.baseline).toEqual({
      kind: 'custom',
      optionIds: ['api-basic', 'api-balanced', 'api-flagship'],
    })
  })

  it('모든 업무의 기준안이 같은 대안이면, single_option이다', async () => {
    // Act
    const { savings } = await summaryOf(
      syntheticScenario({
        baselineSelection: {
          chat: 'api-flagship',
          analysis: 'api-flagship',
          agent: 'api-flagship',
        },
      }),
    )

    // Assert
    expect(savings.baseline).toEqual({ kind: 'single_option', optionIds: ['api-flagship'] })
  })

  it('기준안의 모든 대안이 Closed API이면, 대안이 같아도, closed_api_all이다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' ? { ...option, channel: 'closed' as const } : option,
      ),
    })

    // Act
    const [custom, same] = await Promise.all([
      summaryOf(syntheticScenario(), release),
      summaryOf(
        syntheticScenario({
          baselineSelection: {
            chat: 'api-flagship',
            analysis: 'api-flagship',
            agent: 'api-flagship',
          },
        }),
        release,
      ),
    ])

    // Assert
    expect(custom.savings.baseline.kind).toBe('closed_api_all')
    expect(same.savings.baseline).toEqual({ kind: 'closed_api_all', optionIds: ['api-flagship'] })
  })
})

describe('ComposeDecisionSummary 추천 조합과 절감 기회', () => {
  it('추천 조합의 업무별 선택, 누적 금액, 선택 조합 대비 차이, 바뀌는 업무를 반환한다', async () => {
    // Act: 합성 시나리오의 최저 조합은 chat·analysis 모두 api-balanced이며, 누적 13,680이다.
    const { recommendedMix } = await summaryOf()

    // Assert
    expect(recommendedMix).toEqual({
      selection: [
        { workloadId: 'chat', optionId: 'api-balanced' },
        { workloadId: 'analysis', optionId: 'api-balanced' },
        { workloadId: 'agent', optionId: 'api-flagship' },
      ],
      total: { amount: '13680', currency: 'USD' },
      differenceFromSelected: usd('-21840'),
      changes: [
        { workloadId: 'chat', fromOptionId: 'api-basic', toOptionId: 'api-balanced' },
        { workloadId: 'analysis', fromOptionId: 'gpu-rental', toOptionId: 'api-balanced' },
      ],
      method: 'exhaustive',
    })
  })

  it('업무별로 대안 1개만 바꿨을 때의 감소액을 큰 순서로 최대 5개 반환한다', async () => {
    // Act
    const { savingsOpportunities } = await summaryOf()

    // Assert: 선택 조합 35,520에서 chat을 gpu-rental로 바꾸면, 24,720, api-balanced로 바꾸면, 30,120이다.
    // analysis를 api-balanced로 바꾸면, 19,080이다.
    expect(
      savingsOpportunities.map(({ workloadId, toOptionId, reduction }) => [
        workloadId,
        toOptionId,
        reduction.amount,
      ]),
    ).toEqual([
      ['analysis', 'api-balanced', '16440'],
      ['chat', 'gpu-rental', '10800'],
      ['analysis', 'api-flagship', '6720'],
      ['chat', 'api-balanced', '5400'],
    ])
    expect(savingsOpportunities[0]).toMatchObject({ fromOptionId: 'gpu-rental' })
  })

  it('선택 조합이 이미 최저 비용이면, 추천 조합 차이는 0이고, 바뀌는 업무가 없다', async () => {
    // Act
    const { recommendedMix, savingsOpportunities } = await summaryOf(
      syntheticScenario({
        selection: { chat: 'api-balanced', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(recommendedMix?.changes).toEqual([])
    expect(recommendedMix?.differenceFromSelected).toEqual(usd('0'))
    expect(savingsOpportunities).toEqual([])
  })
})

describe('ComposeDecisionSummary 예시 조직 표시', () => {
  it('기간별 직원 수와 업무 조건이 기준정보 기본값과 같으면 예시 조직 기준으로 표시하고, 대안 선택만 바꾼 경우도 예시 조직이다', async () => {
    // Act
    const base = await summaryOf()
    const reselected = await summaryOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(base.exampleOrganization).toBe(true)
    expect(reselected.exampleOrganization).toBe(true)
  })

  it('직원 수나 업무 조건을 바꾸면 예시 조직이 아니다', async () => {
    // Arrange
    const employees = syntheticScenario({
      periods: [
        { periodId: 'Y1', employees: '1500' },
        { periodId: 'Y2', employees: '2000' },
      ],
    })
    const tier = withWorkload(syntheticScenario(), 'chat', {
      participationRates: { Y1: '0.6', Y2: '0.5' },
    })

    // Act and Assert
    expect((await summaryOf(employees)).exampleOrganization).toBe(false)
    expect((await summaryOf(tier)).exampleOrganization).toBe(false)
  })

  it('같은 값의 다른 10진 표기(1000과 1000.0)는 같은 조건으로 본다', async () => {
    const scenario = syntheticScenario({
      periods: [
        { periodId: 'Y1', employees: '1000.0' },
        { periodId: 'Y2', employees: '2000' },
      ],
    })

    expect((await summaryOf(scenario)).exampleOrganization).toBe(true)
  })
})
