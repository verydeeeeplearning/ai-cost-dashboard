import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertOperatingIdentifier, nonnegativeOperatingDecimal } from './operating-model'

export const REDEPLOYMENT_STAGES = [
  'planned',
  'assignment_confirmed',
  'executed',
  'observed',
] as const
export type RedeploymentStage = (typeof REDEPLOYMENT_STAGES)[number]

export interface RedeploymentSource {
  readonly capacitySourceId: string
  readonly roleId: string
  readonly availableMinutes: string
  readonly evidenceState: 'planned' | 'observed'
}

export interface RedeploymentEvent {
  readonly id: string
  readonly capacitySourceId: string
  readonly targetServiceId: string
  readonly roleId: string
  readonly minutes: string
  readonly stage: RedeploymentStage
  readonly previousEventId: string | null
  readonly evidenceRevisionId: string | null
}

export interface RedeploymentPlan {
  readonly scope: EnterpriseScope
  readonly period: EnterprisePeriod
  readonly sources: readonly RedeploymentSource[]
  readonly events: readonly RedeploymentEvent[]
}

export interface RedeploymentCapacityUsage {
  readonly capacitySourceId: string
  readonly roleId: string
  readonly availableMinutes: Decimal
  readonly stageMinutes: Readonly<Record<RedeploymentStage, Decimal>>
}

/** 사건은 별도 단계로 보존한다. 같은 공수를 단계 사이에서 더해 총편익으로 반환하지 않는다. */
export function validateRedeploymentPlan(plan: RedeploymentPlan): {
  readonly stageMinutes: Readonly<Record<RedeploymentStage, Decimal>>
  readonly capacityUsage: readonly RedeploymentCapacityUsage[]
} {
  assertEnterpriseScope(plan.scope)
  assertEnterprisePeriod(plan.period)
  const sources = new Map<string, RedeploymentSource>()
  for (const source of plan.sources) {
    assertOperatingIdentifier(source.capacitySourceId, 'capacitySourceId')
    assertOperatingIdentifier(source.roleId, 'roleId')
    nonnegativeOperatingDecimal(source.availableMinutes, 'availableMinutes')
    if (
      sources.has(source.capacitySourceId) ||
      !['planned', 'observed'].includes(source.evidenceState)
    )
      throw new InvalidInputError(
        'sources',
        '원천 용량을 중복 등록하거나 근거 단계를 생략할 수 없다.',
      )
    sources.set(source.capacitySourceId, source)
  }
  const events = new Map<string, RedeploymentEvent>()
  for (const event of plan.events) {
    assertOperatingIdentifier(event.id, 'eventId')
    assertOperatingIdentifier(event.targetServiceId, 'targetServiceId')
    if (events.has(event.id))
      throw new InvalidInputError('events', '재투입 사건 식별자가 중복됐다.')
    events.set(event.id, event)
  }
  const stageMinutes: Record<RedeploymentStage, Decimal> = {
    planned: Decimal.ZERO,
    assignment_confirmed: Decimal.ZERO,
    executed: Decimal.ZERO,
    observed: Decimal.ZERO,
  }
  const used = new Map<string, Decimal>()
  const followed = new Set<string>()
  for (const event of plan.events) {
    const source = sources.get(event.capacitySourceId)
    if (!source || source.roleId !== event.roleId || !REDEPLOYMENT_STAGES.includes(event.stage))
      throw new InvalidInputError('events', '원천 용량과 재투입의 역할·단계가 일치해야 한다.')
    const minutes = nonnegativeOperatingDecimal(event.minutes, 'minutes')
    if (event.stage === 'observed' && source.evidenceState !== 'observed')
      throw new InvalidInputError('evidenceState', '실제 관측에는 확인한 원천 용량이 필요하다.')
    if (event.stage === 'planned') {
      if (event.previousEventId !== null)
        throw new InvalidInputError('previousEventId', '계획 사건에는 이전 실행 사건이 없다.')
    } else {
      const previous =
        event.previousEventId === null ? undefined : events.get(event.previousEventId)
      if (
        !previous ||
        REDEPLOYMENT_STAGES.indexOf(previous.stage) + 1 !==
          REDEPLOYMENT_STAGES.indexOf(event.stage) ||
        previous.capacitySourceId !== event.capacitySourceId ||
        previous.targetServiceId !== event.targetServiceId ||
        previous.roleId !== event.roleId ||
        followed.has(previous.id) ||
        minutes.compare(nonnegativeOperatingDecimal(previous.minutes, 'previous.minutes')) > 0
      )
        throw new InvalidInputError(
          'previousEventId',
          '재투입 사건은 같은 대상의 이전 단계와 원량 범위 안에서 연결해야 한다.',
        )
      assertEnterpriseUuid(event.evidenceRevisionId ?? '', 'evidenceRevisionId')
      followed.add(previous.id)
    }
    const key = `${event.stage}:${source.capacitySourceId}`
    const total = (used.get(key) ?? Decimal.ZERO).plus(minutes)
    if (total.compare(nonnegativeOperatingDecimal(source.availableMinutes, 'availableMinutes')) > 0)
      throw new InvalidInputError('minutes', '같은 원천의 공수를 여러 업무에 중복 배정할 수 없다.')
    used.set(key, total)
    stageMinutes[event.stage] = stageMinutes[event.stage].plus(minutes)
  }
  const capacityUsage = plan.sources.map((source) => ({
    capacitySourceId: source.capacitySourceId,
    roleId: source.roleId,
    availableMinutes: nonnegativeOperatingDecimal(source.availableMinutes, 'availableMinutes'),
    stageMinutes: {
      planned: used.get(`planned:${source.capacitySourceId}`) ?? Decimal.ZERO,
      assignment_confirmed:
        used.get(`assignment_confirmed:${source.capacitySourceId}`) ?? Decimal.ZERO,
      executed: used.get(`executed:${source.capacitySourceId}`) ?? Decimal.ZERO,
      observed: used.get(`observed:${source.capacitySourceId}`) ?? Decimal.ZERO,
    },
  }))
  return { stageMinutes, capacityUsage }
}
