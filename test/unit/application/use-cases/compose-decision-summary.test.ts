import { describe, expect, it } from 'vitest'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
  withParticipation,
  withWorkload,
} from '../../../support/application'
import { d } from '../../../support/values'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

async function summaryOf(
  scenario = syntheticScenario(),
  release: ReferenceRelease = syntheticRelease(),
): Promise<DecisionSummaryDto> {
  const useCase = new ComposeDecisionSummary({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
  const result = await useCase.execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

/** GPU가 싸고 처리량이 낮아 처리량 가정에 따라 선택 조합과 기준안의 우열이 바뀌는 기준정보다. */
function throughputSensitiveRelease(): ReferenceRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    gpuSizing: {
      headroomFactor: base.gpuSizing.headroomFactor,
      throughput: { value: d('10000000'), source: 'estimated', sourceRef: 'Sheet!T1' },
    },
    options: base.options.map((option) =>
      option.id === 'gpu-rental' && option.kind === 'gpu' && option.acquisition.kind === 'rental'
        ? {
            ...option,
            acquisition: {
              ...option.acquisition,
              prices: [{ pricingCondition: 'reserved_1_year', pricePerGpu: d('0.01') }],
            },
          }
        : option,
    ),
    defaults: {
      ...base.defaults,
      crossover: { ...base.defaults.crossover, thresholdStep: d('1000000') },
    },
  })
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
