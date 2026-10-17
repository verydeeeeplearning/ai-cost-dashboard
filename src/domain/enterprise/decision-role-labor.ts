import { sameEnterprisePeriod } from './alternative'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { sumCosts, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import type { EnterprisePeriod } from './context'
import type { DecisionAnalysisLaborBasis } from './decision-analysis-labor'
import { decisionAnalysisLaborCost } from './decision-analysis-labor-cost'
import { calculateAssistedOperatingTime, type AiAssistedWorkInput } from './operating-time'

import { DECISION_LABOR_PHASES, type DecisionLaborPhase } from './decision-labor-phase'
export { DECISION_LABOR_PHASES, type DecisionLaborPhase } from './decision-labor-phase'
export interface DecisionRoleLaborInput {
  readonly period: EnterprisePeriod
  readonly assisted: AiAssistedWorkInput
  readonly declaredRoles: readonly string[]
  readonly roles: readonly {
    readonly basis: Pick<DecisionAnalysisLaborBasis, 'selection' | 'reference' | 'pinHash'>
    readonly phases: readonly DecisionLaborPhase[]
  }[]
  readonly syntheticDependency: boolean
}
/** 각 고정 공수 구성은 한 역할에만 귀속합니다. 역할 매핑을 단계명이나 임금 비율에서 추론하지 않습니다. */
export function calculateDecisionRoleLabor(input: DecisionRoleLaborInput) {
  if (!sameEnterprisePeriod(input.period, input.assisted.demand.period))
    throw new InvalidInputError('period', '역할별 공수는 같은 고정 운영 기간을 사용해야 합니다.')
  const alternativeId = input.roles[0]?.basis.selection.alternativeRevisionId
  if (input.roles.some((role) => role.basis.selection.alternativeRevisionId !== alternativeId))
    throw new InvalidInputError(
      'alternativeRevisionId',
      '다른 대안의 역할 임금을 한 대안 비용으로 합산할 수 없습니다.',
    )
  const time = calculateAssistedOperatingTime(input.assisted)
  const minutes = {
    review: time.reviewMinutes,
    accepted_adjustment: time.acceptedAdjustmentMinutes,
    fallback: time.fallbackMinutes,
    operations: time.operationsMinutes,
  }
  const usedPhases = new Set<DecisionLaborPhase>(),
    usedRoles = new Set<string>()
  const rows = input.roles.map(({ basis, phases }) => {
    const roleId = basis.selection.roleId
    if (!input.declaredRoles.includes(roleId) || usedRoles.has(roleId) || !phases.length)
      throw new InvalidInputError(
        'roleId',
        '선언된 역할에 한 임금 근거와 명시 공수 구성이 필요합니다.',
      )
    usedRoles.add(roleId)
    let total = Decimal.ZERO
    for (const phase of phases) {
      if (!DECISION_LABOR_PHASES.includes(phase) || usedPhases.has(phase))
        throw new InvalidInputError('phase', '동일 공수 구성은 한 역할에만 귀속할 수 있습니다.')
      usedPhases.add(phase)
      total = total.plus(minutes[phase])
    }
    const cost = decisionAnalysisLaborCost(
      basis,
      input.period,
      total.toString(),
      input.syntheticDependency,
    )
    return { roleId, phases, minutes: total.toString(), cost }
  })
  const unassignedPhases = DECISION_LABOR_PHASES.filter(
    (phase) => !usedPhases.has(phase) && !minutes[phase].isZero(),
  )
  const subtotal = sumCosts(rows.map((row) => row.cost))
  let total: CostValue = subtotal
  if (unassignedPhases.length) {
    const partial =
      subtotal.status === 'calculated'
        ? subtotal.value
        : subtotal.status === 'unknown'
          ? subtotal.knownPartial
          : undefined
    total = unknownCost(
      'LABOR_ROLE_PHASE_UNCONFIRMED',
      [
        ...(subtotal.status === 'unknown' ? subtotal.missingFields : []),
        ...unassignedPhases.map((phase) => `rolePhase.${phase}`),
      ],
      partial,
    )
  }
  return { rows, total, totalMinutes: time.alternativeMinutes.toString(), unassignedPhases }
}
