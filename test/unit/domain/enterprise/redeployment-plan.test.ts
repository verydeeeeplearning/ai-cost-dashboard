import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  validateRedeploymentPlan,
  type RedeploymentPlan,
} from '@/domain/enterprise/redeployment-plan'

const plan: RedeploymentPlan = {
  scope: { organizationId: '11111111-1111-4111-8111-111111111111', dataMode: 'customer' },
  period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' },
  sources: [
    {
      capacitySourceId: 'released-review-time',
      roleId: 'reviewer',
      availableMinutes: '5200',
      evidenceState: 'planned',
    },
  ],
  events: [
    {
      id: 'plan-A',
      capacitySourceId: 'released-review-time',
      targetServiceId: 'A',
      roleId: 'reviewer',
      minutes: '4000',
      stage: 'planned',
      previousEventId: null,
      evidenceRevisionId: null,
    },
  ],
}

describe('공수 재투입 원량과 단계 구분', () => {
  it('계획 시간을 실행·관측으로 승격하지 않는다', () => {
    const result = validateRedeploymentPlan(plan)
    expect(result.stageMinutes.planned.toString()).toBe('4000')
    expect(result.stageMinutes.executed.toString()).toBe('0')
    expect(result.stageMinutes.observed.toString()).toBe('0')
  })

  it('같은 확보 시간을 두 업무에 중복 배정하지 않는다', () => {
    expect(() =>
      validateRedeploymentPlan({
        ...plan,
        events: [
          ...plan.events,
          { ...plan.events[0]!, id: 'plan-B', targetServiceId: 'B', minutes: '2000' },
        ],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateRedeploymentPlan({ ...plan, sources: [...plan.sources, { ...plan.sources[0]! }] }),
    ).toThrow(InvalidInputError)
  })

  it('배정·실행·관측에는 순서에 맞는 이전 사건과 고정 증빙이 필요하다', () => {
    const confirmed = {
      ...plan.events[0]!,
      id: 'confirm-A',
      stage: 'assignment_confirmed' as const,
      previousEventId: 'plan-A',
      evidenceRevisionId: '22222222-2222-4222-8222-222222222222',
    }
    expect(
      validateRedeploymentPlan({
        ...plan,
        events: [...plan.events, confirmed],
      }).stageMinutes.assignment_confirmed.toString(),
    ).toBe('4000')
    expect(() =>
      validateRedeploymentPlan({ ...plan, events: [{ ...confirmed, stage: 'observed' }] }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateRedeploymentPlan({
        ...plan,
        events: [...plan.events, { ...confirmed, evidenceRevisionId: null }],
      }),
    ).toThrow(InvalidInputError)
  })

  it('재투입 대상 역할 불일치와 음수 원량을 거부한다', () => {
    expect(() =>
      validateRedeploymentPlan({ ...plan, events: [{ ...plan.events[0]!, roleId: 'developer' }] }),
    ).toThrow(InvalidInputError)
    expect(() =>
      validateRedeploymentPlan({
        ...plan,
        sources: [{ ...plan.sources[0]!, availableMinutes: '-4800' }],
      }),
    ).toThrow(InvalidInputError)
  })

  it('계획된 원천을 실제 관측으로 표시하지 않고 역할별 원량을 보존한다', () => {
    const confirmed = {
      ...plan.events[0]!,
      id: 'confirmed',
      stage: 'assignment_confirmed' as const,
      previousEventId: 'plan-A',
      evidenceRevisionId: '22222222-2222-4222-8222-222222222222',
    }
    const executed = {
      ...confirmed,
      id: 'executed',
      stage: 'executed' as const,
      previousEventId: 'confirmed',
    }
    const observed = {
      ...confirmed,
      id: 'observed',
      stage: 'observed' as const,
      previousEventId: 'executed',
    }
    const events = [...plan.events, confirmed, executed, observed]
    expect(() => validateRedeploymentPlan({ ...plan, events })).toThrow(InvalidInputError)
    const result = validateRedeploymentPlan({
      ...plan,
      sources: [{ ...plan.sources[0]!, evidenceState: 'observed' }],
      events,
    })
    expect(result.stageMinutes.observed.toString()).toBe('4000')
    expect(result.capacityUsage[0]!.roleId).toBe('reviewer')
    expect(result.capacityUsage[0]!.stageMinutes.observed.toString()).toBe('4000')
  })

  it('같은 이전 사건을 두 후속 사건으로 복제하지 않는다', () => {
    const confirmed = {
      ...plan.events[0]!,
      id: 'confirmed',
      stage: 'assignment_confirmed' as const,
      previousEventId: 'plan-A',
      evidenceRevisionId: '22222222-2222-4222-8222-222222222222',
    }
    expect(() =>
      validateRedeploymentPlan({
        ...plan,
        events: [...plan.events, confirmed, { ...confirmed, id: 'copy', minutes: '100' }],
      }),
    ).toThrow(InvalidInputError)
  })
})
