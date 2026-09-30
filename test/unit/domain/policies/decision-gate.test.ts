import { describe, expect, it } from 'vitest'
import type { Comparability } from '@/domain/policies/comparability'
import { evaluateDecisionGate, type DecisionGateInput } from '@/domain/policies/decision-gate'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { usd } from '../../../support/values'

const comparable: Comparability = { comparable: true, issues: [] }

const gateInput = (overrides: Partial<DecisionGateInput> = {}): DecisionGateInput => ({
  selectedCosts: [
    { subjectId: 'productivity', cost: calculatedCost(usd('100')) },
    { subjectId: 'research', cost: calculatedCost(usd('200')) },
  ],
  comparability: comparable,
  workloadsWithoutQualityCondition: [],
  throughputSensitiveOptions: [],
  approximatedThroughputOptions: [],
  responseSpeedUnconfirmed: [],
  seatSubscriptionOptions: [],
  unverifiedPriceReleases: [],
  ...overrides,
})

describe('evaluateDecisionGate', () => {
  it('모든 선택 값이 산정되고, 비교 조건이 일치하고, 업무별 품질 조건이 설정되면 결론을 표시한다', () => {
    expect(evaluateDecisionGate(gateInput())).toEqual({ status: 'recommend', reasons: [] })
  })

  it('미산정 선택 값이 있으면 comparison_only 상태와 INCOMPLETE_COST 사유를 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        selectedCosts: [
          { subjectId: 'productivity', cost: calculatedCost(usd('100')) },
          { subjectId: 'research', cost: unknownCost('MISSING_PRICE', ['outputPrice']) },
        ],
      }),
    )

    // Assert
    expect(gate).toEqual({
      status: 'comparison_only',
      reasons: [{ code: 'INCOMPLETE_COST', subjects: ['research'] }],
    })
  })

  it('적용 불가 선택 값은 미산정으로 보지 않는다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        selectedCosts: [{ subjectId: 'per-user', cost: notApplicableCost('ZERO_USERS') }],
      }),
    )

    // Assert
    expect(gate.status).toBe('recommend')
  })

  it('비교 조건이 일치하지 않으면 NOT_COMPARABLE 사유와 문제 코드를 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        comparability: {
          comparable: false,
          issues: [
            { code: 'COST_BOUNDARY', optionId: 'neocloud', missingComponents: ['software'] },
          ],
        },
      }),
    )

    // Assert
    expect(gate).toEqual({
      status: 'comparison_only',
      reasons: [{ code: 'NOT_COMPARABLE', subjects: ['COST_BOUNDARY'] }],
    })
  })

  it('품질 조건을 설정하지 않은 업무가 있으면 QUALITY_CONDITION_MISSING 사유를 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(gateInput({ workloadsWithoutQualityCondition: ['agentic'] }))

    // Assert
    expect(gate).toEqual({
      status: 'comparison_only',
      reasons: [{ code: 'QUALITY_CONDITION_MISSING', subjects: ['agentic'] }],
    })
  })

  it('실패한 조건이 여러 개면 사유를 모두 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        selectedCosts: [{ subjectId: 'research', cost: unknownCost('MISSING_PRICE', []) }],
        workloadsWithoutQualityCondition: ['agentic'],
      }),
    )

    // Assert
    expect(gate.reasons.map((reason) => reason.code)).toEqual([
      'INCOMPLETE_COST',
      'QUALITY_CONDITION_MISSING',
    ])
  })

  it('추정 처리량이 결론에 영향을 주면 conditional 상태다', () => {
    // Act
    const gate = evaluateDecisionGate(gateInput({ throughputSensitiveOptions: ['neocloud'] }))

    // Assert
    expect(gate).toEqual({
      status: 'conditional',
      reasons: [{ code: 'ESTIMATED_THROUGHPUT', subjects: ['neocloud'] }],
    })
  })

  it('응답 속도 목표가 있는 업무의 선택 대안이 응답 속도를 확인하지 못했으면 conditional 상태다', () => {
    // Act
    const gate = evaluateDecisionGate(gateInput({ responseSpeedUnconfirmed: ['productivity'] }))

    // Assert
    expect(gate).toEqual({
      status: 'conditional',
      reasons: [{ code: 'RESPONSE_SPEED_UNCONFIRMED', subjects: ['productivity'] }],
    })
  })

  it('추정 처리량 조건과 응답 속도 확인 필요 조건을 함께 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        throughputSensitiveOptions: ['neocloud'],
        responseSpeedUnconfirmed: ['productivity', 'research'],
      }),
    )

    // Assert
    expect(gate.status).toBe('conditional')
    expect(gate.reasons).toEqual([
      { code: 'ESTIMATED_THROUGHPUT', subjects: ['neocloud'] },
      { code: 'RESPONSE_SPEED_UNCONFIRMED', subjects: ['productivity', 'research'] },
    ])
  })

  it('선택 조합에 좌석형 대안이 있으면 사용량 한도 조건을 붙여 conditional 상태다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({ seatSubscriptionOptions: ['claude-team-standard', 'chatgpt-business'] }),
    )

    // Assert
    expect(gate).toEqual({
      status: 'conditional',
      reasons: [
        { code: 'SEAT_USAGE_LIMIT', subjects: ['claude-team-standard', 'chatgpt-business'] },
      ],
    })
  })

  it('조건부 사유는 추정 처리량, 응답 속도 확인 필요, 좌석 사용량 한도 순서로 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        throughputSensitiveOptions: ['neocloud'],
        responseSpeedUnconfirmed: ['productivity'],
        seatSubscriptionOptions: ['claude-team-standard'],
      }),
    )

    // Assert
    expect(gate.reasons.map(({ code }) => code)).toEqual([
      'ESTIMATED_THROUGHPUT',
      'RESPONSE_SPEED_UNCONFIRMED',
      'SEAT_USAGE_LIMIT',
    ])
  })

  it('업무 길이와 측정 길이가 다른 곡선의 하드웨어 대안을 선택하면, THROUGHPUT_APPROXIMATED 사유로 conditional 상태다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({ approximatedThroughputOptions: ['neocloud-b200'] }),
    )

    // Assert
    expect(gate).toEqual({
      status: 'conditional',
      reasons: [{ code: 'THROUGHPUT_APPROXIMATED', subjects: ['neocloud-b200'] }],
    })
  })

  it('근사 처리량 사유는 추정 처리량 사유 다음, 응답 속도 확인 필요 사유 앞에 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        throughputSensitiveOptions: ['neocloud'],
        approximatedThroughputOptions: ['neocloud-b200'],
        responseSpeedUnconfirmed: ['productivity'],
        seatSubscriptionOptions: ['claude-team-standard'],
        unverifiedPriceReleases: ['2026-06-workbook'],
      }),
    )

    // Assert
    expect(gate.reasons.map(({ code }) => code)).toEqual([
      'PRICE_UNVERIFIED',
      'ESTIMATED_THROUGHPUT',
      'THROUGHPUT_APPROXIMATED',
      'RESPONSE_SPEED_UNCONFIRMED',
      'SEAT_USAGE_LIMIT',
    ])
  })

  it('가격을 검증하지 않은 기준정보를 사용하면, 결론 상태를 conditional로 바꾸고, PRICE_UNVERIFIED 사유를 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(gateInput({ unverifiedPriceReleases: ['2026-06-workbook'] }))

    // Assert
    expect(gate).toEqual({
      status: 'conditional',
      reasons: [{ code: 'PRICE_UNVERIFIED', subjects: ['2026-06-workbook'] }],
    })
  })

  it('가격 검증 사유는 다른 조건부 사유보다 앞에 반환한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        throughputSensitiveOptions: ['neocloud'],
        unverifiedPriceReleases: ['2026-06-workbook'],
      }),
    )

    // Assert
    expect(gate.reasons.map(({ code }) => code)).toEqual([
      'PRICE_UNVERIFIED',
      'ESTIMATED_THROUGHPUT',
    ])
  })

  it('결론 표시 조건을 충족하지 못하면, 가격 검증 사유보다 comparison_only를 우선한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        workloadsWithoutQualityCondition: ['agentic'],
        unverifiedPriceReleases: ['2026-06-workbook'],
      }),
    )

    // Assert
    expect(gate).toEqual({
      status: 'comparison_only',
      reasons: [{ code: 'QUALITY_CONDITION_MISSING', subjects: ['agentic'] }],
    })
  })

  it('결론 표시 조건을 충족하지 못하면 추정 처리량 조건보다 comparison_only를 우선한다', () => {
    // Act
    const gate = evaluateDecisionGate(
      gateInput({
        workloadsWithoutQualityCondition: ['agentic'],
        throughputSensitiveOptions: ['neocloud'],
      }),
    )

    // Assert
    expect(gate.status).toBe('comparison_only')
    expect(gate.reasons.map((reason) => reason.code)).toEqual(['QUALITY_CONDITION_MISSING'])
  })
})
