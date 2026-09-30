import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { ReportDto } from '@/application/dtos/report'
import {
  formatMoneyFull,
  periodRangeLabel,
  periodSpanLabel,
} from '@/presentation/view-models/format'
import {
  reportAssumptionRows,
  reportBasis,
  reportConclusions,
  reportCostText,
  reportDeltaText,
  reportEvidence,
  reportKpis,
  reportPeriodRows,
  reportStatements,
  reportWorkloadRows,
} from '@/presentation/view-models/report-view'
import { summaryEvidence } from '@/presentation/view-models/summary-evidence'
import { syntheticScenario, verifiedRelease } from '../../../support/application'
import { reportFixture } from '../../../support/presentation'

const WITH_UNKNOWN_ANALYSIS = syntheticScenario({
  selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
})

/** 산정한 금액의 전체 표기다. 단위 비용처럼 합성 기준정보에서 직접 계산하지 않은 금액의 기대값에 사용한다. */
const fullText = (cost: CostValueDto) =>
  cost.status === 'calculated' ? formatMoneyFull(cost.value) : cost.status

describe('reportCostText', () => {
  it('산정한 금액은 줄이지 않은 전체 금액으로 표기한다', () => {
    // Act
    const text = reportCostText({
      status: 'calculated',
      value: { amount: '35520', currency: 'USD' },
    })

    // Assert
    expect(text).toBe('$35,520')
  })

  it('미산정 금액은 금액 대신 상태와 사유를 표기하고, 확인된 부분합은 합계와 구분해 표기한다', () => {
    // Act
    const [withoutPartial, withPartial] = [undefined, { amount: '6000', currency: 'USD' }].map(
      (knownPartial) =>
        reportCostText({
          status: 'unknown',
          reasonCode: 'MISSING_PRICE',
          missingFields: ['pricePerGpu'],
          ...(knownPartial === undefined ? {} : { knownPartial }),
        }),
    )

    // Assert
    expect(withoutPartial).toBe('미산정(단가 없음: GPU 단가)')
    expect(withPartial).toBe('미산정(단가 없음: GPU 단가) · 확인된 부분 $6,000')
  })

  it('적용 불가 금액은 상태와 사유를 표기한다', () => {
    // Act
    const text = reportCostText({ status: 'not_applicable', reasonCode: 'ZERO_ALLOCATION_WEIGHT' })

    // Assert
    expect(text).toBe('적용 불가(배분할 사용량 없음)')
  })

  it('차이 금액은 증가에 + 부호를 붙이고, 감소는 - 부호로 표기한다', () => {
    // Act
    const texts = ['16440', '-4480', '0'].map((amount) =>
      reportDeltaText({ status: 'calculated', value: { amount, currency: 'USD' } }),
    )

    // Assert
    expect(texts).toEqual(['+$16,440', '-$4,480', '$0'])
  })
})

describe('reportBasis', () => {
  it('업무 묶음, 기간별 개월 수와 직원 수, 기준정보 버전, 가격 기준, 검증 상태, 단가 조건, 표시 통화, 계산 실행 기록을 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const items = reportBasis(report)

    // Assert
    expect(items.map(({ label, value }) => [label, value])).toEqual([
      ['업무 묶음', '합성 전사 계획'],
      ['기간과 직원 수', '1년차 12개월·직원 1,000명, 2년차 12개월·직원 2,000명'],
      ['기준정보', '합성 기준정보(synthetic-release)'],
      ['가격 기준', '2026-06'],
      ['검증 상태', '검증 전'],
      ['GPU 단가 조건', '1년 예약'],
      ['표시 통화', 'USD(기준정보 통화)'],
      ['계산 실행 ID', report.record.runId],
      ['계산 엔진 버전', report.record.engineVersion],
    ])
  })

  it('원화로 표시하면 적용 환율과 기준정보 환율의 기준일, 원본 위치를 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(syntheticScenario({ displayCurrency: 'KRW' }))

    // Act
    const currency = reportBasis(report).find(({ label }) => label === '표시 통화')

    // Assert
    expect(currency?.value).toBe(
      'KRW, 1 USD = 1,300 KRW(기준정보 환율, 기준일 2026-09-25, 원본 위치 Rates!KRW)',
    )
  })

  it('환율 개정을 선택하면 제공자·기준일·개정 ID로 표시하고 기준정보 환율을 함께 표시한다(2C 6-2)', async () => {
    // Arrange
    const input = syntheticScenario({
      schemaVersion: 5,
      displayCurrency: 'KRW',
      references: {
        publicReleaseId: 'synthetic-release',
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-09-30',
        exchangeRateRevisionId: 'fx-1',
        exchangeRate: { rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' },
        throughputSelections: [],
      },
    })
    const { report } = await reportFixture(input)

    // Act
    const currency = reportBasis(report).find(({ label }) => label === '표시 통화')

    // Assert
    expect(currency?.value).toBe(
      'KRW, 1 USD = 1,355.4 KRW(ECB 환율, 기준일 2026-09-30, 환율 개정 fx-1). 기준정보 환율은 1 USD = 1,300 KRW(기준일 2026-09-25, 원본 위치 Rates!KRW)다.',
    )
  })

  it('사용자가 입력한 환율이면 사용자 입력 환율로 표시하고 기준정보 환율을 함께 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400.5' }),
    )

    // Act
    const currency = reportBasis(report).find(({ label }) => label === '표시 통화')

    // Assert
    expect(currency?.value).toBe(
      'KRW, 1 USD = 1,400.5 KRW(사용자 입력 환율). 기준정보 환율은 1 USD = 1,300 KRW(기준일 2026-09-25, 원본 위치 Rates!KRW)다.',
    )
  })
})

describe('reportKpis', () => {
  it('선택 조합과 기준안의 누적 비용, 기준안 대비 차이와 증감률을 세 자리 유효숫자로 줄여 표시하고, 단위 비용은 전체 금액으로 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const { kpis } = report.summary

    // Act
    const items = reportKpis(report)

    // Assert
    expect(items.map(({ label, value }) => [label, value])).toEqual([
      ['선택 조합 누적 비용(1년차~2년차)', '$35.5K'],
      ['지정한 기준안 누적 비용(1년차~2년차)', '$19.1K'],
      ['지정한 기준안 대비 차이', '+$16.4K(기준안보다 86.2% 높음)'],
      ['직원 1인당 월 비용', fullText(kpis.costPerUserPerMonth.cost)],
      ['요청 1건당 비용', fullText(kpis.costPerRequest.cost)],
    ])
  })

  it('예산을 입력하면 예산 대비 차이와 예산, 전망 금액을 함께 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Act
    const budget = reportKpis(report).find(({ label }) => label === '예산 대비 차이')

    // Assert
    expect(budget?.value).toBe('-$4.48K(예산 $40K, 전망 $35.5K)')
  })

  it('차이를 산정하지 못하면 사유를 한 번만 표기하고, 예산 대비 차이에는 예산 금액만 덧붙인다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
        budget: { mode: 'total', currency: 'USD', total: '40000' },
      }),
    )

    // Act
    const items = reportKpis(report)
    const valueOf = (label: string) => items.find((item) => item.label === label)?.value

    // Assert
    expect(valueOf('지정한 기준안 대비 차이')).toBe('미산정(단가 없음: GPU 단가)')
    expect(valueOf('예산 대비 차이')).toBe('미산정(단가 없음: GPU 단가), 예산 $40K')
  })

  it('값이 긴 기준안 대비 차이와 예산 대비 차이만 한 행 전체를 사용하는 지표로 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Act
    const items = reportKpis(report)

    // Assert
    expect(items.filter(({ wide }) => wide === true).map(({ label }) => label)).toEqual([
      '지정한 기준안 대비 차이',
      '예산 대비 차이',
    ])
  })
})

describe('reportPeriodRows', () => {
  it('기간마다 선택 조합의 기간 비용과 누적 비용, 기준안의 기간 비용, 단위 비용을 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const rows = reportPeriodRows(report)

    // Assert
    expect(
      rows.map(({ label, total, cumulative, baseline, budget, variance }) => [
        label,
        total,
        cumulative,
        baseline,
        budget,
        variance,
      ]),
    ).toEqual([
      ['1년차', '$14,760', '$14,760', '$6,360', undefined, undefined],
      ['2년차', '$20,760', '$35,520', '$12,720', undefined, undefined],
    ])
    expect(rows.map(({ perUser }) => perUser)).toEqual(
      report.summary.budget.periods.map(({ costPerUserPerMonth }) =>
        fullText(costPerUserPerMonth.cost),
      ),
    )
  })

  it('기간별 예산을 입력하면 기간마다 예산과 예산 대비 차이를 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({
        budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
      }),
    )

    // Act
    const rows = reportPeriodRows(report)

    // Assert
    expect(rows.map(({ budget, variance }) => [budget, variance])).toEqual([
      ['$15,000', '-$240'],
      ['$20,000', '+$760'],
    ])
  })
})

describe('reportWorkloadRows', () => {
  it('업무마다 선택 대안과 기준안 대안, 선택 대안에서 업무에 배분한 기간별 금액과 누적 금액을 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const rows = reportWorkloadRows(report)

    // Assert
    // 근거 보기 버튼 이름은 '보고서의 금액 근거' 테스트에서 확인한다.
    expect(
      rows.map(({ workloadId, name, option, baselineOption, periods, cumulative }) => ({
        workloadId,
        name,
        option,
        baselineOption,
        periods,
        cumulative,
      })),
    ).toEqual([
      {
        workloadId: 'chat',
        name: '업무 chat',
        option: 'API api-basic',
        baselineOption: 'API api-basic',
        periods: ['$3,600', '$7,200'],
        cumulative: '$10,800',
      },
      {
        workloadId: 'analysis',
        name: '업무 analysis',
        option: 'GPU 임대',
        baselineOption: 'API api-balanced',
        periods: ['$8,760', '$8,760'],
        cumulative: '$17,520',
      },
      {
        workloadId: 'agent',
        name: '업무 agent',
        option: 'API api-flagship',
        baselineOption: 'API api-flagship',
        periods: ['$2,400', '$4,800'],
        cumulative: '$7,200',
      },
    ])
  })

  it('미산정 금액은 사유와 함께 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture(WITH_UNKNOWN_ANALYSIS)

    // Act
    const analysis = reportWorkloadRows(report).find(({ workloadId }) => workloadId === 'analysis')

    // Assert
    expect(analysis?.periods).toEqual([
      '미산정(단가 없음: GPU 단가)',
      '미산정(단가 없음: GPU 단가)',
    ])
  })
})

describe('reportConclusions', () => {
  it('주 결론은 배포 방식 선택이고, 관련 결론은 필요 예산과 추천 조합의 추가 절감 기회이며, 주 결론과 같은 수치를 반복하는 비용 절감 기회 결론은 제외한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const withRecommendation: ReportDto = {
      ...report,
      summary: {
        ...report.summary,
        recommendedMix: {
          selection: [],
          total: { amount: '1527731.74', currency: 'USD' },
          differenceFromSelected: {
            status: 'calculated',
            value: { amount: '-217000', currency: 'USD' },
          },
          changes: [],
          method: 'exhaustive',
        },
      },
    }

    // Act
    const { primary, related } = reportConclusions(withRecommendation)

    // Assert
    expect(primary?.questionType).toBe('deployment_mix')
    expect(related.map(({ questionType }) => questionType)).toEqual(['budget', 'recommended_mix'])
    expect(related[0]?.text).toMatch(/^필요 예산: /)
    expect(related[1]?.text).toBe(
      '추가 절감 기회: 추천 조합을 적용하면 1년차~2년차 누적 비용이 선택 조합보다 $217K 낮다.',
    )
  })

  it('추천 조합이 없거나 선택 조합보다 낮지 않으면 추가 절감 기회를 표시하지 않는다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const withoutRecommendation: ReportDto = {
      ...report,
      summary: { ...report.summary, recommendedMix: undefined },
    }

    // Act
    const { related } = reportConclusions(withoutRecommendation)

    // Assert
    expect(related.map(({ questionType }) => questionType)).toEqual(['budget'])
  })
})

describe('reportStatements', () => {
  it('결정 질문마다 질문 이름, 상태, 결론 문장, 업무별 선택을 규칙 문장으로 만든다', async () => {
    // Arrange
    const { report } = await reportFixture(syntheticScenario(), verifiedRelease())

    // Act
    const statements = reportStatements(report)

    // Assert
    expect(statements.map(({ question, text }) => [question, text.status])).toEqual([
      ['필요 예산', '결론'],
      ['배포 방식 선택', '결론'],
      ['비용 절감 기회', '결론'],
    ])
    expect(statements[1]?.text.selection).toEqual([
      '업무 chat: API api-basic',
      '업무 analysis: GPU 임대',
      '업무 agent: API api-flagship',
    ])
  })
})

describe('reportAssumptionRows', () => {
  it('가정마다 설명, 원본 위치, 낮은 값·기준값·높은 값의 누적 비용, 변화 폭, 결론 변경 여부를 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const [first] = report.summary.assumptions

    // Act
    const [row] = reportAssumptionRows(report)

    // Assert
    expect(row).toEqual({
      assumptionId: first?.assumptionId,
      label: first?.label,
      note: first?.note,
      sourceRef: first?.sourceRef,
      low: first === undefined ? '' : fullText(first.low.total),
      base: first === undefined ? '' : fullText(first.base.total),
      high: first === undefined ? '' : fullText(first.high.total),
      swing: first === undefined ? '' : fullText(first.swing),
      decision: first?.changesDecision ? '변경' : '변경 없음',
    })
    expect(row?.base).toBe('$35,520')
  })

  it('선택 조합이나 기준안 금액을 산정하지 못해 우열을 판단할 수 없으면 변경 없음으로 단정하지 않는다', async () => {
    // Arrange
    const { report } = await reportFixture(WITH_UNKNOWN_ANALYSIS)
    expect(
      report.summary.assumptions.every(
        ({ base, changesDecision }) => base.preferred === 'undetermined' && !changesDecision,
      ),
    ).toBe(true)

    // Act
    const rows = reportAssumptionRows(report)

    // Assert
    expect(rows.map(({ decision }) => decision)).toEqual(rows.map(() => '판단할 수 없음'))
  })
})

function labelsOf(report: ReportDto) {
  const { overview } = report
  return {
    period: (periodId: string) =>
      overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
    option: (optionId: string) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    range: periodRangeLabel(overview.periods),
    span: periodSpanLabel(overview.periods),
    workload: (workloadId: string) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
  }
}

describe('보고서의 금액 근거', () => {
  it('핵심 지표마다 요약 화면과 같은 근거 보기 대상과 버튼 이름을 둔다', async () => {
    // Arrange
    const { report } = await reportFixture(
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total: '40000' } }),
    )

    // Act
    const items = reportKpis(report)

    // Assert
    expect(items.map(({ label, evidence }) => [label, evidence])).toEqual([
      [
        '선택 조합 누적 비용(1년차~2년차)',
        { target: 'selected', label: '선택 조합 합계 근거 보기' },
      ],
      [
        '지정한 기준안 누적 비용(1년차~2년차)',
        { target: 'baseline', label: '기준안 합계 근거 보기' },
      ],
      ['지정한 기준안 대비 차이', { target: 'difference', label: '기준안 대비 차이 근거 보기' }],
      ['직원 1인당 월 비용', { target: 'perUser', label: '직원 1인당 월 비용 근거 보기' }],
      ['요청 1건당 비용', { target: 'perRequest', label: '요청 1건당 비용 근거 보기' }],
      ['예산 대비 차이', { target: 'budget', label: '예산 대비 차이 근거 보기' }],
    ])
  })

  it('지표와 기간별 비용의 근거는 같은 계산 결과로 만든 요약 화면의 근거와 같다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const labels = labelsOf(report)

    // Act & Assert
    for (const target of [
      'selected',
      'baseline',
      'difference',
      'perUser',
      'perRequest',
      { periodId: 'Y1' },
    ] as const) {
      expect(reportEvidence(report, target, labels)).toEqual(
        summaryEvidence(report.summary, report.mix, target, labels),
      )
    }
  })

  it('업무 행의 근거는 선택한 대안에서 그 업무에 배분한 기간별 금액과 계산 근거다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const cell = report.mix.cells.find(
      ({ workloadId, selected }) => workloadId === 'analysis' && selected,
    )

    // Act
    const evidence = reportEvidence(report, { workloadId: 'analysis' }, labelsOf(report))

    // Assert
    expect(evidence.title).toBe('업무 analysis · GPU 임대 금액 근거')
    expect(evidence.sections).toEqual(
      (cell?.periods ?? []).map((period) => ({
        heading: period.periodId === 'Y1' ? '1년차' : '2년차',
        cost: period.cost,
        evidence: period.evidence,
      })),
    )
    expect(evidence.sections).toHaveLength(2)
  })

  it('업무 행마다 근거 보기 버튼 이름을 조합 표의 칸과 같게 둔다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    const rows = reportWorkloadRows(report)

    // Assert
    expect(rows.map(({ evidenceLabel }) => evidenceLabel)).toEqual([
      '업무 chat · API api-basic 금액 근거 보기',
      '업무 analysis · GPU 임대 금액 근거 보기',
      '업무 agent · API api-flagship 금액 근거 보기',
    ])
  })
})
