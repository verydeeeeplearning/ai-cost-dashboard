import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import {
  assertEnterprisePeriod,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { reconcileContractConsumption, type ContractConsumptionInput } from './contract-consumption'
import { assertCapitalPlan, capitalPeriodCost, type CapitalPlan } from './capital-plan'
import { capitalCashSchedule, type QuotedCapitalSale } from './capital-cash-schedule'
import type { CashEvent } from './contract-cash-schedule'
export interface ContractConsumptionRevision extends EnterpriseScope, EnterpriseRevision {
  readonly consumption: ContractConsumptionInput
  readonly replacesRevisionId: string | null
}
export interface CapitalPlanRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly plan: CapitalPlan
  readonly period: EnterprisePeriod
  readonly recognitionMonths: number
  readonly managementPolicy: 'straight_line_management'
  readonly payments: readonly CashEvent[]
  readonly quotedSale: QuotedCapitalSale | null
}
export function assertContractConsumptionRevision(revision: ContractConsumptionRevision) {
  assertEnterpriseRevision(revision)
  assertSameEnterpriseScope(revision, revision.consumption)
  reconcileContractConsumption(revision.consumption)
  if (revision.replacesRevisionId !== revision.parentRevisionId)
    throw new InvalidInputError(
      'replacesRevisionId',
      '정정은 같은 소비 원장의 이전 개정을 대체해야 한다.',
    )
}
export function assertCapitalPlanRevision(revision: CapitalPlanRevision) {
  assertEnterpriseRevision(revision)
  assertSameEnterpriseScope(revision, revision.plan)
  assertEnterprisePeriod(revision.period)
  assertCapitalPlan(revision.plan)
  if (
    !revision.name.trim() ||
    revision.name.length > 200 ||
    revision.managementPolicy !== 'straight_line_management' ||
    revision.plan.revision.entityId !== revision.entityId ||
    revision.plan.revision.revisionId !== revision.id
  )
    throw new InvalidInputError('capitalPlan', '관리상 정책·계획 개정·이름을 확인해야 한다.')
  const start = new Date(revision.plan.startsAt),
    end = new Date(revision.plan.startsAt)
  end.setUTCMonth(start.getUTCMonth() + revision.recognitionMonths)
  if (
    Date.parse(revision.period.start) !== start.getTime() ||
    Date.parse(revision.period.end) !== end.getTime()
  )
    throw new InvalidInputError(
      'recognitionMonths',
      '현 구현은 계획 시작부터 명시한 정수 달의 관리상 인식을 지원한다.',
    )
  const events = [...revision.payments, ...(revision.quotedSale ? [revision.quotedSale.event] : [])]
  if (
    revision.plan.confidence === 'hypothesis' &&
    events.some((event) => event.confidence !== 'hypothesis')
  )
    throw new InvalidInputError(
      'confidence',
      '가정 계획의 현금 사건을 확정 지급으로 승격할 수 없다.',
    )
  capitalPeriodCost(revision.plan, revision.recognitionMonths)
  capitalCashSchedule(revision.plan, revision.period, revision.payments, revision.quotedSale)
}
