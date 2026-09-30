import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { BuildReport } from '@/application/use-cases/build-report'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  SYNTHETIC_KRW_RATE,
  syntheticScenario,
} from '../../../support/application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareScenario } from '../../../support/hardware-options'

function dependencies() {
  return { referenceData: new FakeReferenceDataRepository(), hasher: new FakeHasher() }
}

async function reportOf(scenario: ScenarioInput = syntheticScenario()) {
  const result = await new BuildReport(dependencies()).execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

function valueOf<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false }): T {
  if (!result.ok) throw new Error('유스케이스가 실패했다')
  return result.value
}

describe('BuildReport', () => {
  it('시나리오 개요, 의사결정 요약, 업무별 조합을 각 화면의 유스케이스와 같은 계산 실행 ID와 결과로 반환한다', async () => {
    // Arrange: 예산과 원화 표시를 포함해 세 결과의 모든 항목을 채운 시나리오다.
    const scenario = syntheticScenario({
      displayCurrency: 'KRW',
      budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
    })
    const shared = dependencies()

    // Act
    const [report, overview, summary, mix] = await Promise.all([
      new BuildReport(shared).execute(scenario),
      new CalculateScenario(shared).execute(scenario),
      new ComposeDecisionSummary(shared).execute(scenario),
      new BuildDeploymentMix(shared).execute(scenario),
    ])

    // Assert
    const value = valueOf(report)
    expect(value.overview).toEqual(valueOf(overview))
    expect(value.summary).toEqual(valueOf(summary))
    expect(value.mix).toEqual(valueOf(mix))
    expect(value.record).toEqual(valueOf(summary).record)
    expect(value.record.runId).toMatch(/^run-[0-9a-f]{16}$/)
  })

  it('기준정보를 한 번만 조회하고 입력 해시를 한 번만 계산한다', async () => {
    // Arrange
    const { referenceData, hasher } = dependencies()

    // Act
    const result = await new BuildReport({ referenceData, hasher }).execute(syntheticScenario())

    // Assert
    expect(result.ok).toBe(true)
    expect(referenceData.requestedReleaseIds).toEqual(['synthetic-release'])
    expect(hasher.inputs).toHaveLength(1)
  })

  it('표시 통화를 지정하지 않으면 기준정보 통화로 표시하고 적용 환율을 기록하지 않는다', async () => {
    // Act
    const report = await reportOf()

    // Assert
    expect(report.currency).toEqual({ calculation: 'USD', display: 'USD' })
  })

  it('원화로 표시하면 기준정보 환율과 단위, 기준일, 원본 위치를 적용 환율로 기록한다', async () => {
    // Act
    const report = await reportOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(report.currency).toEqual({
      calculation: 'USD',
      display: 'KRW',
      exchangeRate: {
        value: SYNTHETIC_KRW_RATE,
        unit: 'KRW/USD',
        userInput: false,
        reference: { value: SYNTHETIC_KRW_RATE, asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
      },
    })
    expect(report.summary.budget.cumulative).toMatchObject({
      value: { amount: '46176000', currency: 'KRW' },
    })
  })

  it('사용자가 입력한 환율을 적용하면 사용자 입력으로 기록하고, 비교할 수 있도록 기준정보 환율을 함께 기록한다', async () => {
    // Act
    const report = await reportOf(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400.50' }),
    )

    // Assert
    expect(report.currency.exchangeRate).toEqual({
      value: '1400.5',
      unit: 'KRW/USD',
      userInput: true,
      reference: { value: SYNTHETIC_KRW_RATE, asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
    })
  })

  it('기준정보 통화를 표시 통화로 지정하면 환산하지 않는다', async () => {
    // Act
    const report = await reportOf(syntheticScenario({ displayCurrency: 'USD' }))

    // Assert
    expect(report.currency).toEqual({ calculation: 'USD', display: 'USD' })
  })

  it('입력 오류는 INVALID_SCENARIO와 필드 경로로 거부한다', async () => {
    // Act
    const result = await new BuildReport(dependencies()).execute(
      syntheticScenario({ selection: { chat: 'api-basic', analysis: 'api-basic', agent: 'x' } }),
    )

    // Assert
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('INVALID_SCENARIO')
    expect(result.error.issues.map(({ path }) => path)).toContain('selection.agent')
  })

  it('보고서를 동결해 화면이 결과를 바꾸지 못하게 한다', async () => {
    // Act
    const report = await reportOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(Object.isFrozen(report)).toBe(true)
    expect(Object.isFrozen(report.currency)).toBe(true)
    expect(Object.isFrozen(report.currency.exchangeRate?.reference)).toBe(true)
  })
})

describe('BuildReport 하드웨어 대안', () => {
  it('하드웨어 대안의 측정 스냅숏은 이름, ID, 조회일과 함께 시나리오에 고정한 내용 해시를 반환한다', async () => {
    // Act
    const result = await new BuildReport({
      ...dependencies(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    }).execute(hardwareScenario())

    // Assert
    const snapshot = comparisonSnapshot()
    const option = valueOf(result).overview.options.find(({ optionId }) => optionId === 'hw-b200')
    expect(option?.hardwareOption?.snapshot).toEqual({
      name: 'SemiAnalysis InferenceX™',
      snapshotId: snapshot.snapshotId,
      contentHash: snapshot.contentHash,
      retrievedAt: snapshot.source.retrievedAt,
    })
  })
})
