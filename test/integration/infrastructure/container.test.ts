import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { createContainer } from '@/infrastructure/config/container'

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

async function defaultScenario(): Promise<ScenarioInput> {
  return valueOf(await createContainer().createDefaultScenario.execute())
}

describe('createContainer', () => {
  it('실제 기준정보의 기본 시나리오를 만들고 업무 수요를 계산한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const overview = valueOf(await container.calculateScenario.execute(scenario))

    // Assert
    expect(scenario.releaseId).toBe('2026-06-workbook')
    expect(overview.record.verification).toBe('unverified')
    // 생산성 업무 1년차: 6,000명 × 0.8 × 10회 × 1.1 × 22일 = 월 1,161,600회, 요청당 800 + 1,200 토큰
    const productivity = overview.workloads.find((item) => item.workloadId === 'productivity')
    expect(productivity?.demand[0]).toMatchObject({
      users: '4800',
      monthlyInputTokens: '929280000',
      monthlyOutputTokens: '1393920000',
      monthlyTotalTokens: '2323200000',
    })
    expect(productivity?.demand[0]?.evidence.inputs[0]?.sourceRef).toBe('Tokenomics Summary!C6')
  })

  it('조립한 유스케이스로 조합, 결론, 전환 지점, 내보내기를 같은 계산 실행 ID로 계산한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const [mix, summary, crossover, file] = await Promise.all([
      container.buildDeploymentMix.execute(scenario).then(valueOf),
      container.composeDecisionSummary.execute(scenario).then(valueOf),
      container.analyzeCrossover.execute(scenario).then(valueOf),
      container.exportResultCsv.execute(scenario).then(valueOf),
    ])

    // Assert
    // Open API Basic 1년차: 월 입력 929.28M × $0.1 + 출력 1,393.92M × $0.2 = $371.712, 12개월
    const cell = mix.cells.find(
      (item) => item.workloadId === 'productivity' && item.optionId === 'open-api-basic',
    )
    expect(cell?.periods?.[0]?.cost).toEqual({
      status: 'calculated',
      value: { amount: '4460.544', currency: 'USD' },
    })
    expect(summary.record.runId).toBe(mix.record.runId)
    expect(crossover.record.runId).toBe(mix.record.runId)
    expect(summary.statements.map((statement) => statement.questionType)).toEqual([
      'budget',
      'deployment_mix',
      'savings',
    ])
    expect(crossover).toMatchObject({
      selfHostOptionId: 'neocloud-a100',
      apiOptionIds: ['closed-api-balanced', 'open-api-balanced'],
    })
    expect(file.fileName).toBe(`ai-cost-${mix.record.runId}.csv`)
    expect(file.content.startsWith('﻿업무,배포 방식,기간')).toBe(true)
    const serialized = JSON.stringify(summary)
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
  })

  it('처리량 측정값 파일을 읽어 기준정보의 가동률로 월 처리량을 구하고 시나리오에 적용한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()
    const csv = [
      '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
      'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
      'Llama 4 Scout,A100,50,0,InferenceX,2026-09-01',
    ].join('\n')

    // Act
    const imported = valueOf(await container.importThroughputMeasurements.execute(csv))
    const [measurement] = imported.measurements
    const [curve] = imported.curves
    if (measurement === undefined || curve === undefined) throw new Error('측정값이 없다')
    const crossover = valueOf(
      await container.analyzeCrossover.execute({ ...scenario, throughput: curve.throughput }),
    )

    // Assert: 2,500 × 3,600 × 730 × 0.75(Infra TCO!AD49)
    expect(imported.utilization).toEqual({ value: '0.75', sourceRef: 'Infra TCO!AD49' })
    expect(measurement.tokensPerGpuPerMonth).toBe('4927500000')
    expect(imported.errors.map(({ rowNumber, field }) => [rowNumber, field])).toEqual([
      [3, 'tokensPerSecondPerGpu'],
    ])
    expect(crossover.throughput).toEqual({
      tokensPerGpuPerMonth: '4927500000',
      source: 'measured',
      sourceRef: 'InferenceX · Llama 4 Scout · A100',
      measuredAt: '2026-09-01',
      curve: [{ interactivity: '50', tokensPerGpuPerMonth: '4927500000' }],
    })
  })

  it('공유 링크로 기본 시나리오를 복원한다', async () => {
    // Arrange
    const { shareStateCodec } = createContainer()
    const scenario = await defaultScenario()

    // Act
    const restored = shareStateCodec.decode(shareStateCodec.encode({ version: 1, scenario }))

    // Assert
    expect(restored.scenario).toEqual(scenario)
  })

  it('브라우저 저장소가 없는 환경에서도 저장은 오류 결과로 끝나고 계산은 계속한다', async () => {
    // Arrange
    const container = createContainer({
      storage: () => {
        throw new ReferenceError('localStorage is not defined')
      },
    })
    const scenario = await defaultScenario()

    // Act
    const saved = await container.scenarioRepository.save({
      id: 'draft',
      name: '초안',
      savedAt: '2026-09-25T00:00:00.000Z',
      scenario,
    })
    const overview = await container.calculateScenario.execute(scenario)

    // Assert
    expect(saved).toMatchObject({ ok: false, error: { code: 'STORAGE_UNAVAILABLE' } })
    expect(overview.ok).toBe(true)
  })

  describe('기본 저장소', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('저장소를 지정하지 않으면 브라우저 저장소(localStorage)에 저장한다', async () => {
      // Arrange
      const items = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        get length() {
          return items.size
        },
        key: (index: number) => [...items.keys()][index] ?? null,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
      })
      const scenario = await defaultScenario()

      // Act
      const saved = await createContainer().scenarioRepository.save({
        id: 'draft',
        name: '초안',
        savedAt: '2026-09-25T00:00:00.000Z',
        scenario,
      })

      // Assert
      expect(saved.ok).toBe(true)
      expect(items.has('ai-cost-dashboard:scenario:draft')).toBe(true)
    })
  })
})
