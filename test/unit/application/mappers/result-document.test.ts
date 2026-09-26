import { describe, expect, it } from 'vitest'
import type { AssumptionDto, TippingPointDto } from '@/application/dtos/decision-summary'
import type { ReportDto } from '@/application/dtos/report'
import { toResultDocument } from '@/application/mappers/result-document'
import { BuildReport } from '@/application/use-cases/build-report'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'

async function syntheticReport(): Promise<ReportDto> {
  const result = await new BuildReport({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  }).execute(syntheticScenario())
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

/** 합성 보고서의 자체 운영 전환 기준 중 일부를 바꾼 보고서다. */
function withTippingPoint(report: ReportDto, change: Partial<TippingPointDto>): ReportDto {
  const tippingPoint = report.summary.tippingPoint
  if (tippingPoint === undefined) throw new Error('합성 보고서에 전환 기준이 없다')
  return { ...report, summary: { ...report.summary, tippingPoint: { ...tippingPoint, ...change } } }
}

describe('toResultDocument', () => {
  it('비교 조건 문제는 비용 포함 범위 문제와 조건 값 문제를 같은 형식으로 기록하고, 없는 값은 null이나 빈 배열로 채운다', async () => {
    // Arrange
    const report = await syntheticReport()
    const changed: ReportDto = {
      ...report,
      mix: {
        ...report.mix,
        comparability: {
          comparable: false,
          optionIds: ['gpu-rental', 'gpu-instance'],
          issues: [
            { code: 'COST_BOUNDARY', optionId: 'api-basic', missingComponents: ['software'] },
            {
              code: 'PRICING_CONDITION',
              entries: [
                { optionId: 'gpu-rental', value: 'on_demand' },
                { optionId: 'gpu-instance', value: 'reserved_1_year' },
              ],
            },
          ],
        },
      },
    }

    // Act
    const document = toResultDocument(changed, syntheticScenario())

    // Assert
    expect(document.comparison.comparable).toBe(false)
    expect(document.comparison.issues).toEqual([
      {
        code: 'COST_BOUNDARY',
        optionId: 'api-basic',
        missingComponents: ['software'],
        entries: [],
      },
      {
        code: 'PRICING_CONDITION',
        optionId: null,
        missingComponents: [],
        entries: [
          { optionId: 'gpu-rental', value: 'on_demand' },
          { optionId: 'gpu-instance', value: 'reserved_1_year' },
        ],
      },
    ])
  })

  it('자체 운영 전환 기준을 찾았으면 기준 처리량과 두 대안의 월 비용, 측정 처리량의 측정일을 기록한다', async () => {
    // Arrange
    const report = withTippingPoint(await syntheticReport(), {
      throughput: {
        tokensPerGpuPerMonth: '3000000000',
        source: 'measured',
        sourceRef: 'user-input',
        measuredAt: '2026-09-01',
      },
      result: {
        status: 'found',
        tokensPerGpuPerMonth: '2500000000',
        selfHostCost: { amount: '1800', currency: 'USD' },
        apiCost: { amount: '1800.5', currency: 'USD' },
      },
    })

    // Act
    const document = toResultDocument(report, syntheticScenario())

    // Assert
    expect(document.tippingPoint?.throughput).toEqual({
      tokensPerGpuPerMonth: '3000000000',
      source: 'measured',
      sourceRef: 'user-input',
      measuredAt: '2026-09-01',
    })
    expect(document.tippingPoint?.result).toEqual({
      status: 'found',
      tokensPerGpuPerMonth: '2500000000',
      selfHostCost: { amount: '1800', currency: 'USD', original: null },
      apiCost: { amount: '1800.5', currency: 'USD', original: null },
      reasonCode: null,
      missingFields: [],
    })
  })

  it('자체 운영 전환 기준을 산정하지 못했으면 금액 없이 사유 코드와 누락 항목을 기록한다', async () => {
    // Arrange
    const report = withTippingPoint(await syntheticReport(), {
      throughput: { tokensPerGpuPerMonth: '1000000000', source: 'estimated' },
      result: { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] },
    })

    // Act
    const document = toResultDocument(report, syntheticScenario())

    // Assert
    expect(document.tippingPoint?.throughput).toEqual({
      tokensPerGpuPerMonth: '1000000000',
      source: 'estimated',
      sourceRef: null,
      measuredAt: null,
    })
    expect(document.tippingPoint?.result).toEqual({
      status: 'unknown',
      tokensPerGpuPerMonth: null,
      selfHostCost: null,
      apiCost: null,
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
    })
  })

  it('조건부 결론의 조건은 조건 코드, 대상, 값으로 기록한다', async () => {
    // Arrange
    const report = await syntheticReport()
    const [budget, mix, savings] = report.summary.statements
    if (budget === undefined || mix === undefined || savings === undefined) {
      throw new Error('합성 보고서에 결론이 없다')
    }
    const condition = { code: 'THROUGHPUT_AT_LEAST', subjectId: 'gpu-rental', value: '800000000' }
    const changed: ReportDto = {
      ...report,
      summary: {
        ...report.summary,
        statements: [budget, { ...mix, status: 'conditional', conditions: [condition] }, savings],
      },
    }

    // Act
    const document = toResultDocument(changed, syntheticScenario())

    // Assert
    expect(document.decisions[1]).toMatchObject({
      status: 'conditional',
      conditions: [condition],
    })
  })

  it('원본 위치가 없는 가정은 sourceRef를 null로 기록한다', async () => {
    // Arrange
    const report = await syntheticReport()
    const [first, ...rest] = report.summary.assumptions
    if (first === undefined) throw new Error('합성 보고서에 가정이 없다')
    const withoutSource = Object.fromEntries(
      Object.entries(first).filter(([key]) => key !== 'sourceRef'),
    ) as AssumptionDto
    const changed: ReportDto = {
      ...report,
      summary: { ...report.summary, assumptions: [withoutSource, ...rest] },
    }

    // Act
    const document = toResultDocument(changed, syntheticScenario())

    // Assert
    expect(document.assumptions[0]?.sourceRef).toBeNull()
    expect(document.assumptions[0]?.assumptionId).toBe(first.assumptionId)
  })

  it('호출한 쪽의 시나리오 입력 객체를 동결하지 않고 복사해 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const document = toResultDocument(await syntheticReport(), scenario)

    // Assert
    expect(Object.isFrozen(scenario)).toBe(false)
    expect(Object.isFrozen(scenario.workloads)).toBe(false)
    expect(document.scenario).not.toBe(scenario)
    expect(document.scenario).toEqual(scenario)
    expect(Object.isFrozen(document.scenario)).toBe(true)
  })
})
