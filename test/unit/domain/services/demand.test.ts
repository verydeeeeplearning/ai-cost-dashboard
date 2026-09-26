import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculateDemand,
  type DemandField,
  type DemandInput,
  type UserCountDemandInput,
} from '@/domain/services/demand'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

function demandInput(overrides: Partial<DemandInput> = {}): DemandInput {
  return {
    employees: d('6000'),
    participationRate: d('0.8'),
    requestsPerUserPerDay: d('10'),
    inputTokensPerRequest: d('800'),
    outputTokensPerRequest: d('1200'),
    multiplier: d('1.1'),
    workingDaysPerMonth: d('22'),
    months: d('12'),
    ...overrides,
  }
}

describe('calculateDemand', () => {
  it('직원 6,000명, 참여율 80%, 일 10회, 요청당 입력 800·출력 1,200 토큰, 배수 1.1, 월 22일, 12개월 수요는 입력 11,151.36M, 출력 16,727.04M 토큰이다', () => {
    // Act
    const result = calculateDemand(demandInput())

    // Assert
    expect(result.users.toString()).toBe('4800')
    expect(result.period.input.toString()).toBe('11151360000')
    expect(result.period.output.toString()).toBe('16727040000')
    expect(result.monthly.input.toString()).toBe('929280000')
    expect(result.monthly.output.toString()).toBe('1393920000')
  })

  it('월 요청 수는 사용자 × 일 요청 수 × 배수 × 월 근무일이고, 기간 요청 수는 월 요청 수 × 개월 수다', () => {
    // Act
    const result = calculateDemand({
      employees: d('6000'),
      participationRate: d('0.8'),
      requestsPerUserPerDay: d('10'),
      inputTokensPerRequest: d('800'),
      outputTokensPerRequest: d('1200'),
      multiplier: d('1.1'),
      workingDaysPerMonth: d('22'),
      months: d('12'),
    })

    // Assert
    expect(result.monthlyRequests.toString()).toBe('1161600')
    expect(result.periodRequests.toString()).toBe('13939200')
  })

  it('참여율이 0이면 사용자와 토큰 수요가 0이다', () => {
    // Act
    const result = calculateDemand(demandInput({ participationRate: d('0') }))

    // Assert
    expect(result.users.isZero()).toBe(true)
    expect(result.period.input.isZero() && result.period.output.isZero()).toBe(true)
  })

  it('직원 수 0은 유효한 입력이다', () => {
    expect(calculateDemand(demandInput({ employees: d('0') })).users.isZero()).toBe(true)
  })

  it.each(['-0.1', '1.01'])('0~1 범위를 벗어난 참여율을 거부한다: %s', (rate) => {
    // Act
    const error = captureError(() => calculateDemand(demandInput({ participationRate: d(rate) })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('participationRate')
  })

  it('업무 간 참여율 합계를 100%로 제한하지 않는다', () => {
    // Arrange
    const rates = ['0.8', '0.5', '0.3', '0.02']

    // Act
    const results = rates.map((rate) =>
      calculateDemand(demandInput({ participationRate: d(rate) })),
    )

    // Assert
    expect(results.map((result) => result.users.toString())).toEqual([
      '4800',
      '3000',
      '1800',
      '120',
    ])
  })

  it.each<[DemandField, string]>([
    ['employees', '-1'],
    ['requestsPerUserPerDay', '-1'],
    ['inputTokensPerRequest', '-1'],
    ['outputTokensPerRequest', '-1'],
    ['multiplier', '0'],
    ['workingDaysPerMonth', '32'],
    ['months', '0'],
  ])('범위를 벗어난 입력값을 거부한다: %s = %s', (field, value) => {
    // Act
    const error = captureError(() => calculateDemand(demandInput({ [field]: d(value) })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('입력값의 원본 위치를 근거에 기록한다', () => {
    // Act
    const { evidence } = calculateDemand(
      demandInput({
        sourceRefs: {
          employees: 'Tokenomics Summary!C6',
          participationRate: 'Calculation - AI Tokenomics Sum!H47',
        },
      }),
    )

    // Assert
    expect(evidence.inputs[0]).toEqual({
      name: 'employees',
      value: '6000',
      unit: 'persons',
      sourceRef: 'Tokenomics Summary!C6',
    })
    expect(evidence.inputs[1]?.sourceRef).toBe('Calculation - AI Tokenomics Sum!H47')
    expect(evidence.inputs[2]).not.toHaveProperty('sourceRef')
  })

  it('근거에 산식 ID와 모든 입력값을 기록한다', () => {
    // Act
    const { evidence } = calculateDemand(demandInput())

    // Assert
    expect(evidence.formulaId).toBe('demand.period_tokens')
    expect(evidence.inputs.map((input) => [input.name, input.value])).toEqual([
      ['employees', '6000'],
      ['participationRate', '0.8'],
      ['requestsPerUserPerDay', '10'],
      ['inputTokensPerRequest', '800'],
      ['outputTokensPerRequest', '1200'],
      ['multiplier', '1.1'],
      ['workingDaysPerMonth', '22'],
      ['months', '12'],
    ])
  })
})

function userCountInput(overrides: Partial<UserCountDemandInput> = {}): UserCountDemandInput {
  return {
    users: d('20000'),
    requestsPerUserPerDay: d('5'),
    inputTokensPerRequest: d('500'),
    outputTokensPerRequest: d('1000'),
    multiplier: d('1'),
    workingDaysPerMonth: d('22'),
    months: d('12'),
    ...overrides,
  }
}

describe('calculateDemand 업무별 사용자 수', () => {
  it('사용자 20,000명, 일 5회, 요청당 입력 500·출력 1,000 토큰, 월 22일, 12개월 수요는 워크북 Cost Analysis I5:J5와 같은 입력 13,200M, 출력 26,400M 토큰이다', () => {
    // Act
    const result = calculateDemand(userCountInput())

    // Assert
    expect(result.users.toString()).toBe('20000')
    expect(result.monthlyRequests.toString()).toBe('2200000')
    expect(result.period.input.toString()).toBe('13200000000')
    expect(result.period.output.toString()).toBe('26400000000')
  })

  it('근거에 업무별 사용자 수 산식과 입력값을 기록하고, 직원 수와 참여율은 기록하지 않는다', () => {
    // Act
    const { evidence } = calculateDemand(
      userCountInput({ sourceRefs: { users: 'Cost Analysis!H5' } }),
    )

    // Assert
    expect(evidence.formulaId).toBe('demand.period_tokens_by_users')
    expect(evidence.inputs.map((input) => [input.name, input.value])).toEqual([
      ['users', '20000'],
      ['requestsPerUserPerDay', '5'],
      ['inputTokensPerRequest', '500'],
      ['outputTokensPerRequest', '1000'],
      ['multiplier', '1'],
      ['workingDaysPerMonth', '22'],
      ['months', '12'],
    ])
    expect(evidence.inputs[0]).toEqual({
      name: 'users',
      value: '20000',
      unit: 'persons',
      sourceRef: 'Cost Analysis!H5',
    })
  })

  it('사용자 수 0은 유효한 입력이며 수요가 0이다', () => {
    // Act
    const result = calculateDemand(userCountInput({ users: d('0') }))

    // Assert
    expect(result.period.input.isZero() && result.period.output.isZero()).toBe(true)
  })

  it('음수 사용자 수를 거부한다', () => {
    // Act
    const error = captureError(() => calculateDemand(userCountInput({ users: d('-1') })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('users')
  })

  it('참여율 수요와 같은 수요 가정 범위를 검사한다', () => {
    // Act
    const error = captureError(() =>
      calculateDemand(userCountInput({ workingDaysPerMonth: d('32') })),
    )

    // Assert
    expect((error as InvalidInputError).field).toBe('workingDaysPerMonth')
  })
})

describe('calculateDemand 입력 형식', () => {
  it('참여율 수요 입력은 직원 수와 참여율을 사용한다', () => {
    // Arrange
    const input: DemandInput = demandInput()

    // Act
    const result = calculateDemand(input)

    // Assert
    expect(result.evidence.formulaId).toBe('demand.period_tokens')
  })
})
