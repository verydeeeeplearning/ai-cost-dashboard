import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  withExperimentEnabled,
  withExperimentValue,
  withExperimentWorkload,
} from '@/presentation/view-models/experiment-edits'
import { syntheticScenario } from '../../../support/application'

const WORKLOAD_ORDER = ['chat', 'analysis', 'agent']

describe('withExperimentEnabled', () => {
  it('처음 켜는 업무 단위 실험은 값을 비워 두고 적용할 수 있는 업무를 모두 고른다', () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const next = withExperimentEnabled(scenario, 'prompt_caching', true, ['chat', 'agent'])

    // Assert
    expect(next.experiments).toEqual({
      promptCaching: {
        enabled: true,
        workloadIds: ['chat', 'agent'],
        readShare: '',
        writeShare: '',
      },
    })
    expect(scenario).not.toHaveProperty('experiments')
  })

  it.each<[Parameters<typeof withExperimentEnabled>[1], Record<string, unknown>]>([
    [
      'model_routing',
      { modelRouting: { enabled: true, workloadIds: ['chat'], topShare: '', routedOptionId: '' } },
    ],
    [
      'context_reduction',
      { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } },
    ],
    ['batch_processing', { batchProcessing: { enabled: true, workloadIds: ['chat'], share: '' } }],
    ['commitment', { commitment: { enabled: true, pricingCondition: '' } }],
    ['gpu_operations', { gpuOperations: { enabled: true, utilization: '', headroomFactor: '' } }],
  ])('실험 종류마다 입력 칸을 비운 설정을 만든다: %s', (kind, expected) => {
    // Act
    const next = withExperimentEnabled(syntheticScenario(), kind, true, ['chat'])

    // Assert
    expect(next.experiments).toEqual(expected)
  })

  it('끄면 입력한 값을 유지하고, 다시 켜면 이전 값과 업무 범위로 계산한다', () => {
    // Arrange
    const scenario: ScenarioInput = {
      ...syntheticScenario(),
      experiments: {
        batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
      },
    }

    // Act
    const off = withExperimentEnabled(scenario, 'batch_processing', false, ['agent', 'chat'])
    const on = withExperimentEnabled(off, 'batch_processing', true, ['agent', 'chat'])

    // Assert
    expect(off.experiments?.batchProcessing).toEqual({
      enabled: false,
      workloadIds: ['agent'],
      share: '0.5',
    })
    expect(on.experiments?.batchProcessing).toEqual({
      enabled: true,
      workloadIds: ['agent'],
      share: '0.5',
    })
  })

  it('다른 실험의 설정은 바꾸지 않는다', () => {
    // Arrange
    const scenario: ScenarioInput = {
      ...syntheticScenario(),
      experiments: { commitment: { enabled: true, pricingCondition: 'on_demand' } },
    }

    // Act
    const next = withExperimentEnabled(scenario, 'gpu_operations', true, [])

    // Assert
    expect(next.experiments?.commitment).toBe(scenario.experiments?.commitment)
  })
})

describe('withExperimentValue', () => {
  it('실험 설정의 입력 칸 하나만 바꾼다', () => {
    // Arrange
    const scenario = withExperimentEnabled(syntheticScenario(), 'prompt_caching', true, ['chat'])

    // Act
    const next = withExperimentValue(scenario, 'prompt_caching', 'readShare', '0.5')

    // Assert
    expect(next.experiments?.promptCaching).toEqual({
      enabled: true,
      workloadIds: ['chat'],
      readShare: '0.5',
      writeShare: '',
    })
  })

  it('설정이 없는 실험의 값을 바꾸면 끈 상태로 값만 기록한다', () => {
    // Act
    const next = withExperimentValue(
      syntheticScenario(),
      'commitment',
      'pricingCondition',
      'on_demand',
    )

    // Assert
    expect(next.experiments?.commitment).toEqual({ enabled: false, pricingCondition: 'on_demand' })
  })
})

describe('withExperimentWorkload', () => {
  it('업무를 고르거나 빼고, 고른 업무는 업무 순서로 정렬한다', () => {
    // Arrange
    const scenario = withExperimentEnabled(syntheticScenario(), 'batch_processing', true, ['agent'])

    // Act
    const added = withExperimentWorkload(scenario, 'batch_processing', 'chat', true, WORKLOAD_ORDER)
    const removed = withExperimentWorkload(
      added,
      'batch_processing',
      'agent',
      false,
      WORKLOAD_ORDER,
    )

    // Assert
    expect(added.experiments?.batchProcessing?.workloadIds).toEqual(['chat', 'agent'])
    expect(removed.experiments?.batchProcessing?.workloadIds).toEqual(['chat'])
  })

  it('이미 고른 업무를 다시 고르면 한 번만 기록한다', () => {
    // Arrange
    const scenario = withExperimentEnabled(syntheticScenario(), 'context_reduction', true, ['chat'])

    // Act
    const next = withExperimentWorkload(scenario, 'context_reduction', 'chat', true, WORKLOAD_ORDER)

    // Assert
    expect(next.experiments?.contextReduction?.workloadIds).toEqual(['chat'])
  })
})
