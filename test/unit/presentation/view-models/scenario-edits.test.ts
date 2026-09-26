import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { withScenarioField } from '@/presentation/view-models/scenario-edits'
import { syntheticScenario } from '../../../support/application'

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
