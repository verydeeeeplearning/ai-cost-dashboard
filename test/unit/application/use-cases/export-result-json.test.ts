import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import {
  RESULT_DOCUMENT_FORMAT,
  RESULT_DOCUMENT_VERSION,
  type ResultCostDto,
  type ResultDocumentDto,
} from '@/application/dtos/result-document'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DocumentExporter, ExportedFile } from '@/application/ports/result-exporter'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { BuildReport } from '@/application/use-cases/build-report'
import { ExportResultJson } from '@/application/use-cases/export-result-json'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  releaseWithRentalSoftwareFee,
  SYNTHETIC_SET,
  syntheticRelease,
  syntheticScenario,
  verifiedRelease,
  withParticipation,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { d } from '../../../support/values'

class CapturingExporter implements DocumentExporter {
  document: ResultDocumentDto | undefined
  baseName: string | undefined

  exportDocument(document: ResultDocumentDto, baseName: string): ExportedFile {
    this.document = document
    this.baseName = baseName
    return { fileName: `${baseName}.json`, mimeType: 'application/json', content: '{}' }
  }
}

function dependencies(release: ScopedRelease = syntheticRelease()) {
  return { referenceData: new FakeReferenceDataRepository(release), hasher: new FakeHasher() }
}

async function exportOf(
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const exporter = new CapturingExporter()
  const result = await new ExportResultJson({ ...dependencies(release), exporter }).execute(
    scenario,
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  if (exporter.document === undefined) throw new Error('문서를 내보내지 않았다')
  return { file: result.value, document: exporter.document, baseName: exporter.baseName }
}

async function reportOf(scenario: ScenarioInput) {
  const result = await new BuildReport(dependencies()).execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

/** 산정한 USD 금액이다. */
const usd = (amount: string): ResultCostDto => ({
  status: 'calculated',
  amount,
  currency: 'USD',
  original: null,
  reasonCode: null,
  missingFields: [],
  knownPartial: null,
})

/** 보고서의 비용 값에서 금액만 꺼낸다. 산정하지 못한 값은 null이다. */
const amountOf = (cost: CostValueDto | undefined) =>
  cost?.status === 'calculated' ? cost.value.amount : null

const WITH_UNKNOWN_ANALYSIS = syntheticScenario({
  selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
})
const PERIOD_BUDGET = {
  mode: 'periods',
  currency: 'USD',
  periods: { Y1: '15000', Y2: '20000' },
} as const

describe('ExportResultJson 계산 기록', () => {
  it('문서 형식과 버전, 계산 실행 기록(기준정보 버전, 가격 기준, 검증 상태, 엔진 버전, 입력 해시)을 기록한다', async () => {
    // Act
    const [{ document }, report] = await Promise.all([exportOf(), reportOf(syntheticScenario())])

    // Assert
    expect(RESULT_DOCUMENT_FORMAT).toBe('ai-cost-dashboard/result')
    expect(RESULT_DOCUMENT_VERSION).toBe(1)
    expect(document.format).toBe(RESULT_DOCUMENT_FORMAT)
    expect(document.version).toBe(RESULT_DOCUMENT_VERSION)
    expect(document.record).toEqual({
      runId: report.record.runId,
      inputHash: report.record.inputHash,
      engineVersion: report.record.engineVersion,
      releaseId: 'synthetic-release',
      releaseTitle: '합성 기준정보',
      priceAsOf: '2026-06',
      verification: 'unverified',
    })
  })

  it('파일 기본 이름에 보고서와 같은 계산 실행 ID를 포함한다', async () => {
    // Act
    const [{ file, baseName }, report] = await Promise.all([
      exportOf(),
      reportOf(syntheticScenario()),
    ])

    // Assert
    expect(baseName).toBe(`ai-cost-${report.record.runId}`)
    expect(file.fileName).toBe(`ai-cost-${report.record.runId}.json`)
  })

  it('계산에 사용한 시나리오 입력, 업무 묶음, 기간을 기록해 같은 결과를 다시 계산할 수 있게 한다', async () => {
    // Arrange
    const scenario = syntheticScenario({ budget: PERIOD_BUDGET })

    // Act
    const { document } = await exportOf(scenario)

    // Assert
    expect(document.scenario).toEqual(scenario)
    expect(document.workloadSet).toEqual({ id: SYNTHETIC_SET.id, name: SYNTHETIC_SET.name })
    expect(document.periods).toEqual([
      { periodId: 'Y1', label: '1년차', months: '12', employees: '1000' },
      { periodId: 'Y2', label: '2년차', months: '12', employees: '2000' },
    ])
  })

  it('입력 오류는 INVALID_SCENARIO로 거부하고 문서를 내보내지 않는다', async () => {
    // Arrange
    const exporter = new CapturingExporter()

    // Act
    const result = await new ExportResultJson({ ...dependencies(), exporter }).execute(
      syntheticScenario({ selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'x' } }),
    )

    // Assert
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('INVALID_SCENARIO')
    expect(exporter.document).toBeUndefined()
  })
})

describe('ExportResultJson 금액', () => {
  it('업무별로 선택 대안과 기준안 대안, 선택 대안에서 업무에 배분한 기간별 금액과 누적 금액을 기록한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(
      document.workloads.map((workload) => [
        workload.workloadId,
        workload.name,
        workload.optionId,
        workload.optionName,
        workload.baselineOptionId,
        workload.baselineOptionName,
        workload.periods.map(({ periodId, cost }) => [periodId, cost.amount]),
        workload.cumulative.amount,
      ]),
    ).toEqual([
      [
        'chat',
        '업무 chat',
        'api-basic',
        'API api-basic',
        'api-basic',
        'API api-basic',
        [
          ['Y1', '3600'],
          ['Y2', '7200'],
        ],
        '10800',
      ],
      [
        'analysis',
        '업무 analysis',
        'gpu-rental',
        'GPU 임대',
        'api-balanced',
        'API api-balanced',
        [
          ['Y1', '8760'],
          ['Y2', '8760'],
        ],
        '17520',
      ],
      [
        'agent',
        '업무 agent',
        'api-flagship',
        'API api-flagship',
        'api-flagship',
        'API api-flagship',
        [
          ['Y1', '2400'],
          ['Y2', '4800'],
        ],
        '7200',
      ],
    ])
    expect(document.workloads[0]?.periods[0]?.cost).toEqual(usd('3600'))
  })

  it('선택 조합과 기준안의 기간 합계, 대안별 누적 금액, 누적 합계, 기준안 대비 차이를 기록한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(document.selected.periods).toEqual([
      { periodId: 'Y1', total: usd('14760'), cumulative: usd('14760') },
      { periodId: 'Y2', total: usd('20760'), cumulative: usd('35520') },
    ])
    expect(document.selected.cumulative).toEqual(usd('35520'))
    expect(
      document.selected.options.map(({ optionId, name, workloadIds, cumulative }) => [
        optionId,
        name,
        workloadIds,
        cumulative.amount,
      ]),
    ).toEqual([
      ['api-basic', 'API api-basic', ['chat'], '10800'],
      ['api-flagship', 'API api-flagship', ['agent'], '7200'],
      ['gpu-rental', 'GPU 임대', ['analysis'], '17520'],
    ])
    expect(document.baseline.cumulative).toEqual(usd('19080'))
    expect(document.comparison).toEqual({
      difference: usd('16440'),
      changeRate: { status: 'calculated', value: '0.861635220126', reasonCode: null },
      comparable: true,
      issues: [],
    })
  })

  it('미산정 금액은 amount를 null로 두고 사유 코드와 누락 항목을 기록하며, 확인된 부분합은 합계가 아니므로 knownPartial에 따로 기록한다', async () => {
    // Arrange
    const unknown = (knownPartial: string | null): ResultCostDto => ({
      status: 'unknown',
      amount: null,
      currency: null,
      original: null,
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
      knownPartial:
        knownPartial === null ? null : { amount: knownPartial, currency: 'USD', original: null },
    })

    // Act
    const { document } = await exportOf(WITH_UNKNOWN_ANALYSIS)

    // Assert
    expect(document.workloads[1]?.periods.map(({ cost }) => cost)).toEqual([
      unknown(null),
      unknown(null),
    ])
    expect(document.workloads[1]?.cumulative).toEqual(unknown(null))
    expect(document.selected.periods.map(({ total }) => total)).toEqual([
      unknown('6000'),
      unknown('12000'),
    ])
    expect(document.selected.cumulative).toEqual(unknown('18000'))
  })

  it('사용량이 없는 기간이 있는 업무가 고정비가 있는 대안을 단독으로 선택해도 업무별 누적 금액의 합은 선택 조합의 누적 금액과 같다', async () => {
    // Arrange: analysis만 gpu-rental을 선택하고 1년차 참여율이 0%다. gpu-rental에는 월 $100의 소프트웨어 비용이 있다.
    const scenario = withParticipation(syntheticScenario(), { analysis: { Y1: '0', Y2: '0.2' } })

    // Act
    const { document } = await exportOf(scenario, releaseWithRentalSoftwareFee())

    // Assert
    const cumulatives = document.workloads.map(({ cumulative }) => cumulative)
    expect(cumulatives.map(({ status }) => status)).toEqual([
      'calculated',
      'calculated',
      'calculated',
    ])
    const sum = cumulatives.reduce((total, { amount }) => total.plus(d(amount ?? '0')), d('0'))
    expect(sum.toString()).toBe(document.selected.cumulative.amount)
    expect(document.workloads[1]?.periods[0]?.cost.amount).toBe('1200')
  })

  it('사용량이 없는 업무 여럿이 고정비가 있는 대안을 함께 선택하면 고정비를 업무 수로 똑같이 나눠, 업무별 누적 금액의 합은 선택 조합의 누적 금액과 같다', async () => {
    // Arrange: chat과 analysis가 gpu-rental을 선택하고 두 업무의 참여율이 0%다.
    const scenario = withParticipation(
      syntheticScenario({
        selection: { chat: 'gpu-rental', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
    )

    // Act
    const { document } = await exportOf(scenario, releaseWithRentalSoftwareFee())

    // Assert: 기간마다 소프트웨어 비용 $1,200을 두 업무가 $600씩 부담한다.
    expect(document.workloads[0]?.periods[0]?.cost.amount).toBe('600')
    expect(document.workloads[1]?.periods[0]?.cost.amount).toBe('600')
    const cumulatives = document.workloads.map(({ cumulative }) => cumulative)
    expect(cumulatives.map(({ status }) => status)).toEqual([
      'calculated',
      'calculated',
      'calculated',
    ])
    const sum = cumulatives.reduce((total, { amount }) => total.plus(d(amount ?? '0')), d('0'))
    expect(sum.toString()).toBe(document.selected.cumulative.amount)
  })

  it('적용 불가 금액은 amount를 null로 설정하고 사유 코드를 기록한다', async () => {
    // Act: 모든 업무의 참여율이 0%이면 요청이 0건이므로, 요청 1건당 비용은 적용 불가다.
    const none = { Y1: '0', Y2: '0' }
    const { document } = await exportOf(
      withParticipation(syntheticScenario(), { chat: none, analysis: none, agent: none }),
    )

    // Assert
    expect(document.unitCosts.costPerRequest).toEqual({
      status: 'not_applicable',
      amount: null,
      currency: null,
      original: null,
      reasonCode: 'ZERO_REQUESTS',
      missingFields: [],
      knownPartial: null,
    })
  })
})

describe('ExportResultJson 표시 통화', () => {
  it('표시 통화가 기준정보 통화이면 적용 환율을 null로 기록한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(document.currency).toEqual({ calculation: 'USD', display: 'USD', exchangeRate: null })
  })

  it('원화로 표시하면 적용 환율과 기준정보 환율의 기준일, 원본 위치를 기록하고, 금액마다 환산 전 금액을 함께 기록한다', async () => {
    // Act
    const { document } = await exportOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(document.currency).toEqual({
      calculation: 'USD',
      display: 'KRW',
      exchangeRate: {
        value: '1300',
        unit: 'KRW/USD',
        userInput: false,
        reference: { value: '1300', asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
      },
    })
    expect(document.selected.cumulative).toEqual({
      status: 'calculated',
      amount: '46176000',
      currency: 'KRW',
      original: { amount: '35520', currency: 'USD' },
      reasonCode: null,
      missingFields: [],
      knownPartial: null,
    })
  })

  it('원화로 표시한 미산정 합계의 확인된 부분합도 환산 전 금액과 함께 기록한다', async () => {
    // Act
    const { document } = await exportOf({ ...WITH_UNKNOWN_ANALYSIS, displayCurrency: 'KRW' })

    // Assert
    expect(document.selected.cumulative).toMatchObject({
      status: 'unknown',
      amount: null,
      currency: null,
      original: null,
      knownPartial: {
        amount: '23400000',
        currency: 'KRW',
        original: { amount: '18000', currency: 'USD' },
      },
    })
  })

  it('사용자가 입력한 환율이면 사용자 입력으로 기록하고, 비교할 수 있도록 기준정보 환율을 함께 기록한다', async () => {
    // Act
    const { document } = await exportOf(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )

    // Assert
    expect(document.currency.exchangeRate).toEqual({
      value: '1400',
      unit: 'KRW/USD',
      userInput: true,
      reference: { value: '1300', asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
    })
    expect(document.selected.cumulative.amount).toBe('49728000')
  })
})

describe('ExportResultJson 결론과 지표', () => {
  it('결론은 문장이 아니라 결정 질문, 상태, 권장 조합, 조건, 사유 코드로 기록한다', async () => {
    // Act
    const { document } = await exportOf(syntheticScenario(), verifiedRelease())

    // Assert
    expect(document.decisions.map(({ questionType, status }) => [questionType, status])).toEqual([
      ['budget', 'recommend'],
      ['deployment_mix', 'recommend'],
      ['savings', 'recommend'],
    ])
    expect(document.decisions[1]).toEqual({
      questionType: 'deployment_mix',
      status: 'recommend',
      recommendation: {
        selection: [
          { workloadId: 'chat', optionId: 'api-basic' },
          { workloadId: 'analysis', optionId: 'gpu-rental' },
          { workloadId: 'agent', optionId: 'api-flagship' },
        ],
        total: { amount: '35520', currency: 'USD', original: null },
        baseline: {
          difference: { amount: '16440', currency: 'USD', original: null },
          changeRate: '0.861635220126',
        },
      },
      conditions: [],
      reasons: [],
    })
  })

  it('필요 예산 결론은 기준안 비교가 없으므로 baseline을 null로 두고, 결론을 내리지 못한 질문은 권장 조합을 null로 기록한다', async () => {
    // Act
    const { document } = await exportOf(
      syntheticScenario({
        baselineSelection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
      verifiedRelease(),
    )

    // Assert
    expect(
      document.decisions.map(({ status, recommendation, reasons }) => [
        status,
        recommendation === null ? null : recommendation.baseline,
        reasons,
      ]),
    ).toEqual([
      ['recommend', null, []],
      ['comparison_only', null, [{ code: 'INCOMPLETE_COST', subjects: ['analysis'] }]],
      ['comparison_only', null, [{ code: 'INCOMPLETE_COST', subjects: ['analysis'] }]],
    ])
    expect(document.decisions[0]?.recommendation?.total).toEqual({
      amount: '35520',
      currency: 'USD',
      original: null,
    })
    expect(document.decisions[1]?.recommendation).toBeNull()
  })

  it('예산을 입력하지 않으면 예산 대비 차이를 null로 기록한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(document.budget).toBeNull()
  })

  it('기간별 예산을 입력하면 누적과 기간별 예산, 전망, 차이, 차이율을 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario({ budget: PERIOD_BUDGET })

    // Act
    const [{ document }, report] = await Promise.all([exportOf(scenario), reportOf(scenario)])

    // Assert
    expect(document.budget).toMatchObject({
      mode: 'periods',
      budget: { amount: '35000', currency: 'USD', original: null },
      forecast: usd('35520'),
      variance: usd('520'),
    })
    expect(document.budget?.varianceRate).toEqual({
      status: 'calculated',
      value:
        report.summary.kpis.budgetVariance?.varianceRate.status === 'calculated'
          ? report.summary.kpis.budgetVariance.varianceRate.value
          : 'missing',
      reasonCode: null,
    })
    expect(
      document.budget?.periods.map(({ periodId, budget, forecast, variance }) => [
        periodId,
        budget.amount,
        forecast.amount,
        variance.amount,
      ]),
    ).toEqual([
      ['Y1', '15000', '14760', '-240'],
      ['Y2', '20000', '20760', '760'],
    ])
  })

  it('총액 예산이면 기간별 차이 없이 누적 예산 대비 차이만 기록한다', async () => {
    // Act
    const { document } = await exportOf(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Assert
    expect(document.budget).toMatchObject({
      mode: 'total',
      budget: { amount: '40000', currency: 'USD', original: null },
      variance: usd('-4480'),
      periods: [],
    })
  })

  it('단위 비용을 전체 기간과 기간별로 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const [{ document }, report] = await Promise.all([exportOf(scenario), reportOf(scenario)])

    // Assert
    const { kpis, budget } = report.summary
    expect(document.unitCosts.costPerUserPerMonth.amount).toBe(
      amountOf(kpis.costPerUserPerMonth.cost),
    )
    expect(document.unitCosts.costPerRequest.amount).toBe(amountOf(kpis.costPerRequest.cost))
    expect(
      document.unitCosts.periods.map(({ periodId, costPerUserPerMonth, costPerRequest }) => [
        periodId,
        costPerUserPerMonth.amount,
        costPerRequest.amount,
      ]),
    ).toEqual(
      budget.periods.map((period) => [
        period.periodId,
        amountOf(period.costPerUserPerMonth.cost),
        amountOf(period.costPerRequest.cost),
      ]),
    )
    expect(document.unitCosts.costPerUserPerMonth.status).toBe('calculated')
  })

  it('가정별 낮은 값, 기준값, 높은 값의 누적 금액과 변화 폭, 결론 변경 여부를 변화 폭이 큰 순서로 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const [{ document }, report] = await Promise.all([exportOf(scenario), reportOf(scenario)])

    // Assert
    expect(document.assumptions.map(({ assumptionId }) => assumptionId)).toEqual(
      report.summary.assumptions.map(({ assumptionId }) => assumptionId),
    )
    const [first] = document.assumptions
    const [expected] = report.summary.assumptions
    expect(first).toMatchObject({
      assumptionId: expected?.assumptionId,
      label: expected?.label,
      changesDecision: expected?.changesDecision,
      low: { preferred: expected?.low.preferred, total: { amount: amountOf(expected?.low.total) } },
      base: {
        preferred: expected?.base.preferred,
        total: { amount: amountOf(expected?.base.total) },
      },
      high: {
        preferred: expected?.high.preferred,
        total: { amount: amountOf(expected?.high.total) },
      },
      swing: { amount: amountOf(expected?.swing) },
    })
    expect(document.assumptions.length).toBeGreaterThan(0)
  })

  it('자체 운영 전환의 기준이 되는 GPU 처리량과 확인 사항을 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const [{ document }, report] = await Promise.all([exportOf(scenario), reportOf(scenario)])

    // Assert
    const expected = report.summary.tippingPoint
    expect(document.tippingPoint).toMatchObject({
      selfHostOptionId: 'gpu-rental',
      apiOptionId: expected?.apiOptionId,
      periodId: expected?.periodId,
      monthlyTokens: expected?.monthlyTokens,
      result: { status: expected?.result.status },
    })
    expect(document.knownIssues).toEqual([
      { id: 'sample-issue', title: '확인 사항', detail: '설명', refs: ['Sheet!A1'] },
    ])
  })

  it('JSON으로 직렬화해도 값이 바뀌지 않도록 undefined 대신 null을 사용한다', async () => {
    // Arrange: 원화 표시, 기간별 예산, 미산정 금액을 모두 포함한 시나리오다.
    const scenario = { ...WITH_UNKNOWN_ANALYSIS, displayCurrency: 'KRW', budget: PERIOD_BUDGET }

    // Act
    const { document } = await exportOf(scenario)

    // Assert
    expect(JSON.parse(JSON.stringify(document))).toStrictEqual(document)
  })
})

describe('ExportResultJson 비교 조건과 전환 기준', () => {
  it('기준안 누적 금액이 0이면 증감률 없이 차이만 기록하고, 전환 기준은 null로 기록한다', async () => {
    // Arrange
    const none = { Y1: '0', Y2: '0' }

    // Act
    const { document } = await exportOf(
      withParticipation(syntheticScenario(), { chat: none, analysis: none, agent: none }),
    )

    // Assert
    expect(document.comparison.changeRate).toEqual({
      status: 'not_applicable',
      value: null,
      reasonCode: 'ZERO_BASELINE',
    })
    expect(document.decisions[1]?.recommendation?.baseline).toEqual({
      difference: { amount: '0', currency: 'USD', original: null },
      changeRate: null,
    })
    expect(document.tippingPoint).toBeNull()
  })

  it('비용 포함 범위가 다른 대안을 비교하면 대안별로 빠진 비용 요소를 기록한다', async () => {
    // Arrange: GPU 임대 대안에만 소프트웨어 비용을 포함한다. 문제는 기준정보의 대안 순서로 기록한다.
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
    const { document } = await exportOf(syntheticScenario(), release)

    // Assert
    expect(document.comparison.comparable).toBe(false)
    expect(document.comparison.issues).toEqual(
      ['api-basic', 'api-balanced', 'api-flagship'].map((optionId) => ({
        code: 'COST_BOUNDARY',
        optionId,
        missingComponents: ['software'],
        entries: [],
      })),
    )
  })

  it('전환 기준 처리량을 찾지 못했으면 금액 없이 사유 코드를 기록하고, 계산에 사용한 처리량과 운영 고정비를 기록한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(document.tippingPoint).toEqual({
      selfHostOptionId: 'gpu-rental',
      apiOptionId: 'api-balanced',
      periodId: 'Y2',
      monthlyTokens: '500000000',
      throughput: {
        tokensPerGpuPerMonth: '1000000000',
        source: 'estimated',
        sourceRef: 'Sheet!T1',
        measuredAt: null,
      },
      operatingCostPerMonth: usd('1000'),
      result: {
        status: 'not_found',
        tokensPerGpuPerMonth: null,
        selfHostCost: null,
        apiCost: null,
        reasonCode: 'FIXED_COST_EXCEEDS',
        missingFields: [],
      },
    })
  })
})

describe('ExportResultJson 하드웨어 대안', () => {
  const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1'
  const curveSource =
    'SemiAnalysis InferenceX™ · inferencex-2026-09-29 · b200 sglang mtp fp8 · 1024/1024 · 2026-09-18'

  /** analysis 업무에 B200 대안을 선택한 형식 4 시나리오다. */
  const selectedHardware = () =>
    hardwareScenario(undefined, {
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })

  function hardwareDependencies() {
    return {
      ...dependencies(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    }
  }

  async function hardwareExportOf(scenario: ScenarioInput) {
    const exporter = new CapturingExporter()
    const result = await new ExportResultJson({ ...hardwareDependencies(), exporter }).execute(
      scenario,
    )
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    if (exporter.document === undefined) throw new Error('문서를 내보내지 않았다')
    return exporter.document
  }

  it('하드웨어 대안마다 하드웨어, 호스팅, 모델, 가격과 가격 출처, 측정 스냅숏의 ID와 해시, 업무별 측정 곡선과 근사 여부를 기록한다', async () => {
    // Act
    const document = await hardwareExportOf(selectedHardware())

    // Assert
    const snapshot = comparisonSnapshot()
    const curve = (workloadId: string) => ({
      workloadId,
      curveId: comparisonCurves.mtpB200.id,
      operatingPoint: '30',
      operatingPointSource: 'input',
      range: { min: '25', max: '90' },
      measuredLength: { isl: 1024, osl: 1024 },
      approximated: true,
      measuredAt: '2026-09-18',
      runUrl: RUN,
      sourceRef: curveSource,
    })
    expect(document.hardware).toEqual([
      {
        optionId: 'hw-b200',
        name: 'NeoCloud GPU · B200',
        hardwareId: 'b200',
        hardwareName: 'B200',
        vendor: 'nvidia',
        hosting: 'neocloud',
        modelKey: 'alpha-bench',
        modelName: 'Alpha-Bench',
        precision: 'fp8',
        gpusPerUnit: '1',
        price: {
          hourlyPerGpu: { amount: '4', currency: 'USD', original: null },
          source: 'public_list',
          pricingCondition: 'on_demand',
          entryId: 'lambda-b200',
          sourceRef: 'https://prices.example.com/lambda-b200',
          asOf: '2026-09-29',
        },
        snapshot: {
          name: 'SemiAnalysis InferenceX™',
          snapshotId: snapshot.snapshotId,
          contentHash: snapshot.contentHash,
          retrievedAt: snapshot.source.retrievedAt,
        },
        workloads: [curve('chat'), curve('analysis')],
        tippingPoint: expect.anything(),
      },
    ])
  })

  it('하드웨어 대안의 전환 조건은 요약과 같은 충족 여부, 측정 처리량, 월 비용, 전환 기준 처리량을 기록한다', async () => {
    // Arrange
    const scenario = selectedHardware()

    // Act
    const [document, report] = await Promise.all([
      hardwareExportOf(scenario),
      new BuildReport(hardwareDependencies()).execute(scenario),
    ])

    // Assert
    if (!report.ok) throw new Error(JSON.stringify(report.error))
    const [expected] = report.value.summary.hardwareTippingPoints ?? []
    if (expected === undefined) throw new Error('하드웨어 전환 조건이 없다')
    const money = (value: CostValueDto) =>
      value.status === 'calculated'
        ? expect.objectContaining({ status: 'calculated', amount: value.value.amount })
        : expect.objectContaining({ status: value.status, amount: null })
    expect(document.hardware?.[0]?.tippingPoint).toEqual({
      apiOptionId: expected.apiOptionId,
      apiOptionName: 'API api-balanced',
      periodId: expected.periodId,
      monthlyTokens: expected.monthlyTokens,
      measured: { tokensPerGpuPerMonth: '2680560000', approximated: true },
      selfHostCost: money(expected.selfHostCost),
      apiCost: money(expected.apiCost),
      operatingCostPerMonth: money(expected.operatingCostPerMonth),
      status: expected.status,
      result: expect.objectContaining({ status: expected.result.status }),
    })
  })

  it('하드웨어 대안이 없는 시나리오의 문서에는 hardware 속성을 두지 않아 형식 1·2·3의 문서와 결과 해시를 유지한다', async () => {
    // Act
    const { document } = await exportOf()

    // Assert
    expect(document).not.toHaveProperty('hardware')
  })

  it('하드웨어 대안의 기록도 JSON으로 직렬화해도, 값이 바뀌지 않도록 undefined 대신 null을 사용한다', async () => {
    // Arrange: 조직 견적은 가격 목록 항목, 출처 주소, 조회일이 없다.
    const scenario = hardwareScenario([
      hardwareOptionInput({
        price: { hourlyPerGpu: '3.5', source: 'org_quote', pricingCondition: 'on_demand' },
      }),
    ])

    // Act
    const document = await hardwareExportOf(scenario)

    // Assert
    expect(document.hardware?.[0]?.price).toEqual({
      hourlyPerGpu: { amount: '3.5', currency: 'USD', original: null },
      source: 'org_quote',
      pricingCondition: 'on_demand',
      entryId: null,
      sourceRef: null,
      asOf: null,
    })
    expect(JSON.parse(JSON.stringify(document))).toStrictEqual(document)
  })
})
