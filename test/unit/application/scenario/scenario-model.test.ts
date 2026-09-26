import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { buildScenarioModel, isPriced } from '@/application/scenario/scenario-model'
import { required } from '@/application/scenario/required'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import {
  releaseWithPurchaseOption,
  syntheticRelease,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import { d } from '../../../support/values'

const demandOf = (
  model: ReturnType<typeof buildScenarioModel>,
  workloadId: string,
  periodId = 'Y1',
) =>
  required(
    model.demands.find((item) => item.workloadId === workloadId && item.periodId === periodId),
    `${workloadId}.${periodId}`,
  )

const optionOf = (
  model: ReturnType<typeof buildScenarioModel>,
  optionId: string,
): DeploymentOption =>
  required(
    model.options.find(({ id }) => id === optionId),
    optionId,
  )

describe('buildScenarioModel', () => {
  it('품질 조건을 설정하지 않은 업무는 가장 낮은 등급으로 모든 대안을 비교한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'agent', { requiredTier: null }),
      syntheticRelease(),
    )

    // Assert
    expect(model.workloads[2]?.requiredTier).toBe('basic')
    expect(model.workloadEntries[2]?.requiredTier).toBeNull()
    expect(model.workloadsWithoutQualityCondition).toEqual(['agent'])
  })

  it('참여율 배수를 적용해도 참여율은 1을 넘지 않는다', () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'chat', {
      participationRates: { Y1: '0.9', Y2: '0.5' },
    })

    // Act
    const model = buildScenarioModel(scenario, syntheticRelease(), {
      adjustment: { kind: 'participation_multiplier', factor: d('1.5') },
    })

    // Assert
    expect(demandOf(model, 'chat', 'Y1').participationRate.toString()).toBe('1')
    expect(demandOf(model, 'chat', 'Y2').participationRate.toString()).toBe('0.75')
  })

  it('업무 토큰 가정은 대상 업무의 요청당 토큰만 바꾸고 근거에 사용자 입력으로 기록한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease(), {
      adjustment: {
        kind: 'workload_tokens',
        workloadId: 'agent',
        inputTokensPerRequest: d('20000'),
        outputTokensPerRequest: d('5000'),
      },
    })

    // Assert
    const agent = demandOf(model, 'agent')
    expect(agent.result.monthly.input.toString()).toBe('40000000')
    expect(
      agent.result.evidence.inputs.find(({ name }) => name === 'inputTokensPerRequest')?.sourceRef,
    ).toBe('user-input')
    expect(demandOf(model, 'chat').result.monthly.input.toString()).toBe('100000000')
  })

  it('업무 수요 가정을 바꾸면 수요에 반영하고 바꾼 항목만 근거에 사용자 입력으로 기록한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'chat', {
        demand: { requestsPerUserPerDay: '20', multiplier: '1.5', workingDaysPerMonth: '20' },
      }),
      syntheticRelease(),
    )

    // Assert
    const chat = demandOf(model, 'chat')
    const sources = Object.fromEntries(
      chat.result.evidence.inputs.map(({ name, sourceRef }) => [name, sourceRef]),
    )
    expect(chat.result.monthly.input.toString()).toBe('300000000')
    expect(sources['requestsPerUserPerDay']).toBe('user-input')
    expect(sources['multiplier']).toBe('user-input')
    expect(sources['workingDaysPerMonth']).not.toBe('user-input')
    expect(sources['inputTokensPerRequest']).not.toBe('user-input')
    expect(demandOf(model, 'analysis').result.monthly.input.toString()).toBe(
      demandOf(
        buildScenarioModel(syntheticScenario(), syntheticRelease()),
        'analysis',
      ).result.monthly.input.toString(),
    )
  })

  it('민감도 분석의 토큰 가정은 사용자가 바꾼 요청당 토큰보다 우선한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'agent', {
        demand: { inputTokensPerRequest: '1', outputTokensPerRequest: '1' },
      }),
      syntheticRelease(),
      {
        adjustment: {
          kind: 'workload_tokens',
          workloadId: 'agent',
          inputTokensPerRequest: d('20000'),
          outputTokensPerRequest: d('5000'),
        },
      },
    )

    // Assert
    expect(demandOf(model, 'agent').result.monthly.input.toString()).toBe('40000000')
  })

  it('처리량 배수는 시나리오의 측정 처리량에 적용하고 출처를 유지한다', () => {
    // Arrange
    const scenario: ScenarioInput = syntheticScenario({
      throughput: {
        tokensPerGpuPerMonth: '3000000000',
        source: 'measured',
        sourceRef: 'bench.csv',
        measuredAt: '2026-09-01',
      },
    })

    // Act
    const model = buildScenarioModel(scenario, syntheticRelease(), {
      adjustment: { kind: 'throughput_multiplier', factor: d('0.5') },
    })

    // Assert
    expect(model.throughput).toEqual({
      tokensPerGpuPerMonth: d('1500000000'),
      source: 'measured',
      sourceRef: 'bench.csv',
      measuredAt: '2026-09-01',
    })
    const gpu = optionOf(model, 'gpu-rental')
    expect(gpu.kind === 'gpu' && gpu.capacity.throughput?.tokensPerGpuPerMonth.toString()).toBe(
      '1500000000',
    )
  })

  it('처리량을 직접 지정하면 원본 위치 없이 추정값으로 표시한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease(), {
      throughput: d('5000000000'),
    })

    // Assert
    expect(model.throughput).toEqual({ tokensPerGpuPerMonth: d('5000000000'), source: 'estimated' })
  })

  it('기준정보 처리량에 원본 위치가 없으면 원본 위치 없이 사용한다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      gpuSizing: {
        ...base.gpuSizing,
        throughput: { value: d('1000000000'), source: 'estimated' },
      },
    })

    // Act & Assert
    expect(buildScenarioModel(syntheticScenario(), release).throughput).toEqual({
      tokensPerGpuPerMonth: d('1000000000'),
      source: 'estimated',
    })
  })

  it('구매 대안은 단가 조건과 관계없이 구매 단가를 사용한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), releaseWithPurchaseOption())

    // Assert
    const owned = optionOf(model, 'gpu-owned')
    expect(owned.kind === 'gpu' && owned.acquisition).toEqual({
      kind: 'purchase',
      pricePerGpu: undefined,
      pricePerUnit: d('100000'),
      sourceRef: 'Capex!P1',
    })
    expect(isPriced(owned)).toBe(true)
  })

  it('단가가 하나라도 없는 API 대안은 단가 확인 전이다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === 'api-basic'
          ? { ...option, pricing: { outputPerMillion: d('2') } }
          : option,
      ),
    })

    // Act & Assert
    expect(isPriced(optionOf(buildScenarioModel(syntheticScenario(), release), 'api-basic'))).toBe(
      false,
    )
  })

  it.each<[string, ScenarioInput]>([
    ['기간', syntheticScenario({ periods: [{ periodId: 'Y1', employees: '1000' }] })],
    ['업무', { ...syntheticScenario(), workloads: syntheticScenario().workloads.slice(1) }],
    ['참여율', withWorkload(syntheticScenario(), 'chat', { participationRates: { Y1: '0.5' } })],
  ])('형식 검사를 통과하지 않은 입력은 결함으로 거부한다: %s', (_label, input) => {
    expect(() => buildScenarioModel(input, syntheticRelease())).toThrow(
      '검사를 통과한 입력에 없는 값이다',
    )
  })
})
