import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  withDemandValue,
  withResponseTarget,
  withScenarioField,
} from '@/presentation/view-models/scenario-edits'
import { syntheticScenario, withWorkload } from '../../../support/application'

describe('withScenarioField', () => {
  it('값을 지정하면 그 항목만 바꾼 새 시나리오를 만들고 원래 시나리오는 그대로 둔다', () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const next = withScenarioField(scenario, 'budget', {
      mode: 'total',
      currency: 'USD',
      total: '40000',
    })

    // Assert
    expect(next).toEqual({
      ...scenario,
      budget: { mode: 'total', currency: 'USD', total: '40000' },
    })
    expect(scenario).not.toHaveProperty('budget')
  })

  it('값을 비우면 항목을 빼서 기본값으로 계산하게 한다', () => {
    // Arrange
    const scenario: ScenarioInput = {
      ...syntheticScenario(),
      budget: { mode: 'total', currency: 'USD', total: '40000' },
    }

    // Act
    const next = withScenarioField(scenario, 'budget', undefined)

    // Assert
    expect(next).not.toHaveProperty('budget')
    expect(next.workloads).toBe(scenario.workloads)
  })

  it('처리량 항목도 같은 방식으로 바꾸고 비운다', () => {
    // Arrange
    const scenario = syntheticScenario()
    const throughput = { tokensPerGpuPerMonth: '1000000000', source: 'measured' as const }

    // Act
    const withValue = withScenarioField(scenario, 'throughput', throughput)
    const cleared = withScenarioField(withValue, 'throughput', undefined)

    // Assert
    expect(withValue.throughput).toEqual(throughput)
    expect(cleared).not.toHaveProperty('throughput')
  })
})

describe('withDemandValue', () => {
  it('업무 하나의 수요 가정 항목을 바꾸고 다른 업무와 원래 시나리오는 그대로 둔다', () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const next = withDemandValue(scenario, 'chat', 'requestsPerUserPerDay', '12')

    // Assert
    expect(next.workloads[0]?.demand).toEqual({ requestsPerUserPerDay: '12' })
    expect(next.workloads[1]).toBe(scenario.workloads[1])
    expect(scenario.workloads[0]).not.toHaveProperty('demand')
  })

  it('값을 비우면 그 항목만 빼고, 남은 항목이 없으면 수요 가정 입력을 뺀다', () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'chat', {
      demand: { requestsPerUserPerDay: '12', multiplier: '1.2' },
    })

    // Act
    const partly = withDemandValue(scenario, 'chat', 'requestsPerUserPerDay', undefined)
    const cleared = withDemandValue(partly, 'chat', 'multiplier', undefined)

    // Assert
    expect(partly.workloads[0]?.demand).toEqual({ multiplier: '1.2' })
    expect(cleared.workloads[0]).not.toHaveProperty('demand')
  })
})

describe('withResponseTarget', () => {
  const chatOf = (scenario: ReturnType<typeof syntheticScenario>) =>
    scenario.workloads.find(({ workloadId }) => workloadId === 'chat')

  it('응답 속도 목표 항목 하나를 바꾸고, 입력하지 않은 항목은 빈 값으로 둔다', () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const next = withResponseTarget(scenario, 'chat', 'outputTokens', '500')

    // Assert
    expect(chatOf(next)?.responseTarget).toEqual({ outputTokens: '500', completionSeconds: '' })
    expect(chatOf(scenario)).not.toHaveProperty('responseTarget')
  })

  it('두 항목이 모두 비면 응답 속도 목표를 뺀다', () => {
    // Arrange
    const scenario = withResponseTarget(syntheticScenario(), 'chat', 'outputTokens', '500')

    // Act
    const next = withResponseTarget(scenario, 'chat', 'outputTokens', '')

    // Assert
    expect(chatOf(next)).not.toHaveProperty('responseTarget')
  })
})
