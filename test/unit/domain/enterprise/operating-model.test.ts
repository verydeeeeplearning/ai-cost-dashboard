import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { validateOperatingModel, type OperatingModel } from '@/domain/enterprise/operating-model'

const period = { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' }
const model: OperatingModel = {
  scope: { organizationId: '11111111-1111-4111-8111-111111111111', dataMode: 'demo' },
  period,
  populationId: 'inquiries',
  steps: [
    {
      id: 'draft',
      executionMode: 'automated',
      predecessorStepIds: [],
      inputUnit: 'item',
      outputUnit: 'item',
      humanMinutesPerItem: '0',
      processingMinutesPerItem: '1',
      waitingMinutesPerItem: '0',
      roleId: null,
      branch: null,
      retryPolicyId: 'retry',
    },
    {
      id: 'review',
      executionMode: 'assist',
      predecessorStepIds: ['draft'],
      inputUnit: 'item',
      outputUnit: 'item',
      humanMinutesPerItem: '3',
      processingMinutesPerItem: '5',
      waitingMinutesPerItem: '2',
      roleId: 'reviewer',
      branch: null,
      retryPolicyId: null,
    },
    {
      id: 'edit',
      executionMode: 'human',
      predecessorStepIds: ['review'],
      inputUnit: 'item',
      outputUnit: 'item',
      humanMinutesPerItem: '3',
      processingMinutesPerItem: '3',
      waitingMinutesPerItem: '0',
      roleId: 'reviewer',
      branch: { groupId: 'acceptance', branchId: 'accepted' },
      retryPolicyId: null,
    },
    {
      id: 'fallback',
      executionMode: 'human',
      predecessorStepIds: ['review'],
      inputUnit: 'item',
      outputUnit: 'item',
      humanMinutesPerItem: '8',
      processingMinutesPerItem: '8',
      waitingMinutesPerItem: '0',
      roleId: 'reviewer',
      branch: { groupId: 'acceptance', branchId: 'fallback' },
      retryPolicyId: null,
    },
  ],
  retryPolicies: [{ id: 'retry', maxAdditionalAttempts: 1, retryFraction: '0.1' }],
  branchGroups: [
    {
      id: 'acceptance',
      populationId: 'inquiries',
      branches: [
        { id: 'accepted', fraction: '0.7' },
        { id: 'fallback', fraction: '0.3' },
      ],
      unclassifiedFraction: '0',
    },
  ],
  capacities: [
    {
      id: 'person-1',
      capacitySourceId: 'person-1-month',
      roleId: 'reviewer',
      availableMinutes: '10000',
    },
  ],
  assignments: [{ stepId: 'review', capacityId: 'person-1', minutes: '10000' }],
}

describe('업무 단계 실행과 인력 용량', () => {
  it('분기와 재시도가 명시된 DAG를 허용한다', () => {
    expect(validateOperatingModel(model).executionOrder).toEqual([
      'draft',
      'review',
      'edit',
      'fallback',
    ])
  })

  it('실행 의존의 순환과 없는 선행 단계를 거부한다', () => {
    const first = model.steps[0]!
    expect(() =>
      validateOperatingModel({
        ...model,
        steps: [{ ...first, predecessorStepIds: ['edit'] }, ...model.steps.slice(1)],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateOperatingModel({
        ...model,
        steps: [{ ...first, predecessorStepIds: ['missing'] }, ...model.steps.slice(1)],
      }),
    ).toThrow(InvalidInputError)
  })

  it('검수 뒤 양쪽 분기 전체 실행과 다른 모집단을 거부한다', () => {
    expect(() =>
      validateOperatingModel({
        ...model,
        branchGroups: [
          {
            ...model.branchGroups[0]!,
            branches: [
              { id: 'accepted', fraction: '1' },
              { id: 'fallback', fraction: '1' },
            ],
          },
        ],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateOperatingModel({
        ...model,
        branchGroups: [{ ...model.branchGroups[0]!, populationId: 'different' }],
      }),
    ).toThrow(InvalidInputError)
  })

  it('인력의 같은 원천 용량을 복제하거나 상한을 초과 배정하지 않는다', () => {
    expect(() =>
      validateOperatingModel({
        ...model,
        capacities: [...model.capacities, { ...model.capacities[0]!, id: 'copy' }],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateOperatingModel({
        ...model,
        assignments: [
          ...model.assignments,
          { stepId: 'edit', capacityId: 'person-1', minutes: '1' },
        ],
      }),
    ).toThrow(InvalidInputError)
  })

  it('무제한 재시도와 처리시간을 사람 공수로 사용하는 자동화 단계를 거부한다', () => {
    expect(() =>
      validateOperatingModel({
        ...model,
        retryPolicies: [{ ...model.retryPolicies[0]!, maxAdditionalAttempts: NaN }],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateOperatingModel({
        ...model,
        steps: [{ ...model.steps[0]!, humanMinutesPerItem: '1' }, ...model.steps.slice(1)],
      }),
    ).toThrow(InvalidInputError)
  })
})
