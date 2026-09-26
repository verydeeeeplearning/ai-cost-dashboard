import { describe, expect, it } from 'vitest'
import { createWorkload, type Workload } from '@/domain/entities/workload'
import { InvalidInputError, UnknownQualityTierError } from '@/domain/errors/domain-error'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { workloadProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

describe('createWorkload', () => {
  it('유효한 속성으로 업무를 생성하고, 생성한 업무는 변경할 수 없다', () => {
    // Act
    const workload = createWorkload(workloadProps())

    // Assert
    expect(workload.id).toBe('productivity')
    expect(workload.requiredTier).toBe('basic')
    expect(workload.demandProfile.multiplier.toString()).toBe('1.1')
    expect(workload.usageMode).toBe('interactive')
    expect(Object.isFrozen(workload)).toBe(true)
    expect(Object.isFrozen(workload.demandProfile)).toBe(true)
  })

  it.each<[string, Partial<Workload>]>([
    ['id', { id: 'Productivity' }],
    ['id', { id: '' }],
    ['name', { name: '   ' }],
    ['dataRequirement', { dataRequirement: 'cloud' as never }],
    ['usageMode', { usageMode: 'batch' as never }],
  ])('%s 값이 형식에 맞지 않으면 거부한다', (field, overrides) => {
    // Act
    const error = captureError(() => createWorkload(workloadProps(overrides)))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('응답 속도 목표를 보관하고, 응답 속도를 출력 토큰 수와 완료 시간으로 다시 계산한다', () => {
    // Arrange
    const target = createResponseTarget({ outputTokens: d('500'), completionSeconds: d('10') })

    // Act
    const workload = createWorkload(
      workloadProps({ responseTarget: { ...target, interactivity: d('999') } }),
    )

    // Assert
    expect(workload.responseTarget?.interactivity.toString()).toBe('50')
    expect(Object.isFrozen(workload.responseTarget)).toBe(true)
  })

  it('범위를 벗어난 응답 속도 목표를 거부한다', () => {
    // Arrange
    const responseTarget = {
      outputTokens: d('500'),
      completionSeconds: d('0'),
      interactivity: d('1'),
    }

    // Act
    const error = captureError(() => createWorkload(workloadProps({ responseTarget })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('completionSeconds')
  })

  it('알 수 없는 품질 등급을 거부한다', () => {
    expect(() => createWorkload(workloadProps({ requiredTier: 'premium' as never }))).toThrow(
      UnknownQualityTierError,
    )
  })

  it.each<[keyof Workload['demandProfile'], string]>([
    ['requestsPerUserPerDay', '-1'],
    ['inputTokensPerRequest', '-1'],
    ['outputTokensPerRequest', '-1'],
    ['multiplier', '0'],
    ['workingDaysPerMonth', '32'],
    ['workingDaysPerMonth', '-1'],
  ])('범위를 벗어난 수요 조건을 거부한다: %s = %s', (field, value) => {
    // Arrange
    const demandProfile = { ...workloadProps().demandProfile, [field]: d(value) }

    // Act
    const error = captureError(() => createWorkload(workloadProps({ demandProfile })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})
