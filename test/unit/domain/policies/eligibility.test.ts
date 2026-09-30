import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  maxResponseSpeedOf,
} from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import {
  apiOptionProps,
  gpuOptionProps,
  hardwareOptionProps,
  seatOptionProps,
  workloadProps,
} from '../../../support/builders'
import { d } from '../../../support/values'

describe('evaluateEligibility', () => {
  it('Flagship 업무에 Balanced 자체 운영 대안을 선택하면 TIER_INSUFFICIENT로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ id: 'agentic', requiredTier: 'flagship' }))
    const option = createGpuOption(gpuOptionProps({ qualityTier: 'balanced' }))

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [{ code: 'TIER_INSUFFICIENT', required: 'flagship', offered: 'balanced' }],
    })
  })

  it('자체 관리 환경이 필요한 업무에 외부 API 대안을 선택하면 DATA_CONSTRAINT로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ dataRequirement: 'self_managed_only' }))
    const option = createApiOption(apiOptionProps())

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [
        { code: 'DATA_CONSTRAINT', required: 'self_managed', offered: 'provider_managed' },
      ],
    })
  })

  it('여러 조건을 위반하면 사유를 모두 반환한다', () => {
    // Arrange
    const workload = createWorkload(
      workloadProps({ requiredTier: 'flagship', dataRequirement: 'self_managed_only' }),
    )
    const option = createApiOption(apiOptionProps({ qualityTier: 'balanced' }))

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility.eligible).toBe(false)
    if (eligibility.eligible) return
    expect(eligibility.violations.map((violation) => violation.code)).toEqual([
      'TIER_INSUFFICIENT',
      'DATA_CONSTRAINT',
    ])
  })

  it('조건을 충족하면 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ requiredTier: 'basic' }))

    // Act & Assert
    expect(evaluateEligibility(workload, createApiOption(apiOptionProps()))).toEqual({
      eligible: true,
    })
  })

  it('요구 등급보다 높은 등급의 대안도 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ requiredTier: 'balanced' }))
    const option = createApiOption(apiOptionProps({ qualityTier: 'flagship' }))

    // Act & Assert
    expect(evaluateEligibility(workload, option).eligible).toBe(true)
  })

  it('자체 관리 환경 요구 조건은 자체 관리 GPU 대안이 충족한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ dataRequirement: 'self_managed_only' }))

    // Act & Assert
    expect(evaluateEligibility(workload, createGpuOption(gpuOptionProps())).eligible).toBe(true)
  })
})

describe('evaluateEligibility · 사용 방식 조건', () => {
  const seat = createSeatOption(seatOptionProps())

  it('자동 실행 업무에 좌석형 대안을 선택하면 USAGE_MODE_UNSUPPORTED로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ usageMode: 'automated' }))

    // Act
    const eligibility = evaluateEligibility(workload, seat)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [
        { code: 'USAGE_MODE_UNSUPPORTED', required: 'automated', offered: 'interactive' },
      ],
    })
  })

  it('사람이 직접 사용하는 업무에는 좌석형 대안을 선택할 수 있고, 요금제 사용량 한도는 확인 필요 조건으로 반환한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ usageMode: 'interactive' }))

    // Act & Assert: 좌석 비용은 요금제 사용량 한도를 넘는 사용량을 포함하지 않으므로 한도 충족 여부를 확인할 수 없다.
    expect(evaluateEligibility(workload, seat)).toEqual({
      eligible: true,
      unconfirmed: [{ code: 'SEAT_USAGE_LIMIT' }],
    })
  })

  it('자동 실행 업무도 API 대안과 GPU 대안은 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ usageMode: 'automated' }))

    // Act & Assert
    expect(evaluateEligibility(workload, createApiOption(apiOptionProps())).eligible).toBe(true)
    expect(evaluateEligibility(workload, createGpuOption(gpuOptionProps())).eligible).toBe(true)
  })

  it('자체 관리 환경이 필요한 업무에는 공급업체 환경의 좌석형 대안을 선택할 수 없다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ dataRequirement: 'self_managed_only' }))

    // Act
    const eligibility = evaluateEligibility(workload, seat)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [
        { code: 'DATA_CONSTRAINT', required: 'self_managed', offered: 'provider_managed' },
      ],
    })
  })
})

describe('evaluateEligibility · 응답 속도 조건', () => {
  /** 출력 500토큰을 10초 안에 완료하는 목표다. 사용자당 초당 50토큰이 필요하다. */
  const target = createResponseTarget({ outputTokens: d('500'), completionSeconds: d('10') })

  /** 응답 속도가 최대 maxInteractivity인 처리량 곡선을 가진 GPU 대안이다. */
  const gpuWithCurve = (maxInteractivity: string) => {
    const base = gpuOptionProps()
    return createGpuOption({
      ...base,
      capacity: {
        ...base.capacity,
        throughput: {
          tokensPerGpuPerMonth: d('3000000000'),
          source: 'measured',
          curve: createThroughputCurve([
            { interactivity: d('10'), throughput: d('3000000000') },
            { interactivity: d(maxInteractivity), throughput: d('1000000000') },
          ]),
        },
      },
    })
  }

  it('GPU 대안의 최대 응답 속도가 목표보다 낮으면 RESPONSE_SPEED_INSUFFICIENT로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ responseTarget: target }))

    // Act
    const eligibility = evaluateEligibility(workload, gpuWithCurve('40'))

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [{ code: 'RESPONSE_SPEED_INSUFFICIENT', required: d('50'), offered: d('40') }],
    })
  })

  it('GPU 대안의 최대 응답 속도가 목표 이상이면 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ responseTarget: target }))

    // Act & Assert
    expect(evaluateEligibility(workload, gpuWithCurve('50'))).toEqual({ eligible: true })
  })

  it('API 대안의 응답 속도가 목표보다 낮으면 차단하고, 목표 이상이면 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ responseTarget: target }))
    const slow = createApiOption(apiOptionProps({ responseSpeed: { interactivity: d('35') } }))
    const fast = createApiOption(
      apiOptionProps({ responseSpeed: { interactivity: d('80'), sourceRef: 'provider-docs' } }),
    )

    // Act & Assert
    expect(evaluateEligibility(workload, slow)).toEqual({
      eligible: false,
      violations: [{ code: 'RESPONSE_SPEED_INSUFFICIENT', required: d('50'), offered: d('35') }],
    })
    expect(evaluateEligibility(workload, fast)).toEqual({ eligible: true })
  })

  it('응답 속도를 확인할 수 없으면 차단하지 않고 확인 필요 상태로 반환한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ responseTarget: target }))
    const unconfirmed = [{ code: 'RESPONSE_SPEED_UNCONFIRMED', required: d('50') }]

    // Act & Assert
    expect(evaluateEligibility(workload, createApiOption(apiOptionProps()))).toEqual({
      eligible: true,
      unconfirmed,
    })
    expect(evaluateEligibility(workload, createGpuOption(gpuOptionProps()))).toEqual({
      eligible: true,
      unconfirmed,
    })
  })

  it('응답 속도 자료가 없는 좌석형 대안은 응답 속도와 사용량 한도를 모두 확인 필요 조건으로 반환한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ responseTarget: target }))

    // Act & Assert
    expect(evaluateEligibility(workload, createSeatOption(seatOptionProps()))).toEqual({
      eligible: true,
      unconfirmed: [
        { code: 'RESPONSE_SPEED_UNCONFIRMED', required: d('50') },
        { code: 'SEAT_USAGE_LIMIT' },
      ],
    })
  })

  it('응답 속도 목표가 없으면 응답 속도를 확인하지 않는다', () => {
    // Arrange
    const workload = createWorkload(workloadProps())

    // Act & Assert
    expect(evaluateEligibility(workload, gpuWithCurve('40'))).toEqual({ eligible: true })
    expect(evaluateEligibility(workload, createApiOption(apiOptionProps()))).toEqual({
      eligible: true,
    })
  })

  it('다른 조건을 위반하면 위반 사유만 반환하고 확인 필요 상태는 반환하지 않는다', () => {
    // Arrange
    const workload = createWorkload(
      workloadProps({ requiredTier: 'flagship', responseTarget: target }),
    )

    // Act
    const eligibility = evaluateEligibility(workload, createApiOption(apiOptionProps()))

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [{ code: 'TIER_INSUFFICIENT', required: 'flagship', offered: 'balanced' }],
    })
  })
})

describe('evaluateEligibility · 하드웨어 대안의 업무별 곡선', () => {
  /** 출력 500토큰을 10초 안에 완료하는 목표다. 사용자당 초당 50토큰이 필요하다. */
  const within10Seconds = (outputTokens: string) =>
    createResponseTarget({ outputTokens: d(outputTokens), completionSeconds: d('10') })

  it('업무 곡선의 가장 빠른 측정점이 목표 응답 속도보다 느리면, 차단하고, 목표 이상이면, 선택할 수 있다', () => {
    // Arrange: chat과 batch의 곡선은 응답 속도 60까지 측정했다.
    const option = createGpuOption(hardwareOptionProps())
    const workload = (id: string, outputTokens: string) =>
      createWorkload(workloadProps({ id, responseTarget: within10Seconds(outputTokens) }))

    // Act & Assert
    expect(evaluateEligibility(workload('chat', '700'), option)).toEqual({
      eligible: false,
      violations: [{ code: 'RESPONSE_SPEED_INSUFFICIENT', required: d('70'), offered: d('60') }],
    })
    expect(evaluateEligibility(workload('batch', '600'), option)).toEqual({ eligible: true })
    expect(maxResponseSpeedOf(option, 'chat')).toEqual(d('60'))
  })

  it('측정 곡선을 적용하지 않은 업무에는 사용할 수 없고, 곡선을 적용한 업무를 함께 반환한다', () => {
    // Arrange
    const option = createGpuOption(hardwareOptionProps(['chat', 'batch']))
    const workload = createWorkload(
      workloadProps({ id: 'agent', responseTarget: within10Seconds('500') }),
    )

    // Act & Assert
    expect(maxResponseSpeedOf(option, 'agent')).toBeUndefined()
    expect(evaluateEligibility(workload, option)).toEqual({
      eligible: false,
      violations: [{ code: 'WORKLOAD_CURVE_MISSING', required: 'agent', offered: 'chat,batch' }],
    })
  })
})
