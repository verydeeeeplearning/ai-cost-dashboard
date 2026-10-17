import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  ENTERPRISE_QUANTITY_UNITS,
  assertEnterprisePeriod,
  assertEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseQuantityUnit,
  type EnterpriseScope,
} from './context'

export interface RetryPolicy {
  readonly id: string
  readonly maxAdditionalAttempts: number
  readonly retryFraction: string
}

export interface AppliedEffectRef {
  readonly effectId: string
  readonly appliedBy: 'engine' | 'ledger' | 'operating_model'
}

export interface OperatingStep {
  readonly id: string
  readonly executionMode: 'human' | 'assist' | 'automated'
  readonly predecessorStepIds: readonly string[]
  readonly inputUnit: EnterpriseQuantityUnit
  readonly outputUnit: EnterpriseQuantityUnit
  readonly humanMinutesPerItem: string
  readonly processingMinutesPerItem: string
  readonly waitingMinutesPerItem: string
  readonly roleId: string | null
  readonly branch: { readonly groupId: string; readonly branchId: string } | null
  readonly retryPolicyId: string | null
}

export interface OperatingBranchGroup {
  readonly id: string
  readonly populationId: string
  readonly branches: readonly { readonly id: string; readonly fraction: string }[]
  readonly unclassifiedFraction: string
}

export interface OperatingRoleCapacity {
  readonly id: string
  readonly capacitySourceId: string
  readonly roleId: string
  readonly availableMinutes: string
}

export interface OperatingRoleAssignment {
  readonly stepId: string
  readonly capacityId: string
  readonly minutes: string
}

export interface OperatingModel {
  readonly scope: EnterpriseScope
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly steps: readonly OperatingStep[]
  readonly retryPolicies: readonly RetryPolicy[]
  readonly branchGroups: readonly OperatingBranchGroup[]
  readonly capacities: readonly OperatingRoleCapacity[]
  readonly assignments: readonly OperatingRoleAssignment[]
}

export function assertOperatingIdentifier(value: string, field: string): void {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value !== value.trim() ||
    value.length > 200
  ) {
    throw new InvalidInputError(field, '식별자는 공백 없이 1~200자여야 한다.')
  }
}

export function nonnegativeOperatingDecimal(value: string, field: string): Decimal {
  const decimal = parseEnterpriseDecimal(value, field)
  if (decimal.isNegative()) throw new InvalidInputError(field, '원량은 0 이상이어야 한다.')
  return decimal
}

export function operatingFraction(value: string, field: string): Decimal {
  const fraction = nonnegativeOperatingDecimal(value, field)
  if (fraction.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, '비율은 0 이상 1 이하여야 한다.')
  return fraction
}

export function assertRetryPolicy(policy: RetryPolicy): void {
  assertOperatingIdentifier(policy.id, 'retryPolicy.id')
  if (
    !Number.isSafeInteger(policy.maxAdditionalAttempts) ||
    policy.maxAdditionalAttempts < 0 ||
    policy.maxAdditionalAttempts > 100
  ) {
    throw new InvalidInputError(
      'maxAdditionalAttempts',
      '추가 재시도 상한은 0~100의 정수여야 한다.',
    )
  }
  operatingFraction(policy.retryFraction, 'retryFraction')
}

export function assertAppliedEffectsOnce(effects: readonly AppliedEffectRef[]): void {
  const ids = new Set<string>()
  for (const effect of effects) {
    assertOperatingIdentifier(effect.effectId, 'effectId')
    if (
      !['engine', 'ledger', 'operating_model'].includes(effect.appliedBy) ||
      ids.has(effect.effectId)
    ) {
      throw new InvalidInputError(
        'appliedEffectRefs',
        '같은 효과를 여러 계산 계층에 중복 적용할 수 없다.',
      )
    }
    ids.add(effect.effectId)
  }
}

function uniqueIds(values: readonly { readonly id: string }[], field: string): void {
  const ids = new Set<string>()
  for (const value of values) {
    assertOperatingIdentifier(value.id, field)
    if (ids.has(value.id)) throw new InvalidInputError(field, '식별자가 중복됐다.')
    ids.add(value.id)
  }
}

/** 실행 선행만 DAG로 검사한다. 공유 자원의 일반 참조는 이 그래프의 간선이 아니다. */
export function validateOperatingModel(model: OperatingModel): {
  readonly executionOrder: readonly string[]
} {
  assertEnterpriseScope(model.scope)
  assertEnterprisePeriod(model.period)
  assertOperatingIdentifier(model.populationId, 'populationId')
  if (model.steps.length === 0 || model.steps.length > 1000)
    throw new InvalidInputError('steps', '업무 단계는 1~1000개여야 한다.')
  uniqueIds(model.steps, 'stepId')
  uniqueIds(model.retryPolicies, 'retryPolicyId')
  uniqueIds(model.branchGroups, 'branchGroupId')
  uniqueIds(model.capacities, 'capacityId')
  model.retryPolicies.forEach(assertRetryPolicy)
  for (const group of model.branchGroups) {
    if (group.populationId !== model.populationId || group.branches.length === 0)
      throw new InvalidInputError('branchGroups', '분기는 같은 모집단을 명시해야 한다.')
    uniqueIds(group.branches, 'branchId')
    const total = group.branches.reduce(
      (sum, branch) => sum.plus(operatingFraction(branch.fraction, 'branch.fraction')),
      operatingFraction(group.unclassifiedFraction, 'unclassifiedFraction'),
    )
    if (!total.equals(Decimal.ONE))
      throw new InvalidInputError('branchGroups', '분기율과 미분류율의 합계는 1이어야 한다.')
  }
  const byId = new Map(model.steps.map((step) => [step.id, step]))
  for (const step of model.steps) {
    if (
      !['human', 'assist', 'automated'].includes(step.executionMode) ||
      !ENTERPRISE_QUANTITY_UNITS.includes(step.inputUnit) ||
      !ENTERPRISE_QUANTITY_UNITS.includes(step.outputUnit)
    )
      throw new InvalidInputError('steps', '실행 방식과 입력·출력 단위가 유효해야 한다.')
    const humanMinutes = nonnegativeOperatingDecimal(
      step.humanMinutesPerItem,
      'humanMinutesPerItem',
    )
    nonnegativeOperatingDecimal(step.processingMinutesPerItem, 'processingMinutesPerItem')
    nonnegativeOperatingDecimal(step.waitingMinutesPerItem, 'waitingMinutesPerItem')
    if (step.executionMode === 'automated' && (!humanMinutes.isZero() || step.roleId !== null))
      throw new InvalidInputError(
        'humanMinutesPerItem',
        '자동화 단계에 사람 작업시간을 합산할 수 없다.',
      )
    if (step.executionMode !== 'automated') assertOperatingIdentifier(step.roleId ?? '', 'roleId')
    if (
      new Set(step.predecessorStepIds).size !== step.predecessorStepIds.length ||
      step.predecessorStepIds.some((id) => !byId.has(id))
    )
      throw new InvalidInputError('predecessorStepIds', '선행 단계는 중복 없는 실제 단계여야 한다.')
    if (
      step.retryPolicyId !== null &&
      !model.retryPolicies.some((policy) => policy.id === step.retryPolicyId)
    )
      throw new InvalidInputError('retryPolicyId', '재시도 정책이 없다.')
    if (step.branch !== null) {
      const group = model.branchGroups.find((entry) => entry.id === step.branch?.groupId)
      if (!group?.branches.some((branch) => branch.id === step.branch?.branchId))
        throw new InvalidInputError('branch', '단계의 분기는 선언한 분기여야 한다.')
      for (const predecessorId of step.predecessorStepIds) {
        const previousBranch = byId.get(predecessorId)?.branch
        if (
          previousBranch?.groupId === step.branch.groupId &&
          previousBranch.branchId !== step.branch.branchId
        )
          throw new InvalidInputError('branch', '상호 배타 분기를 연속 실행할 수 없다.')
      }
    }
  }
  const executionOrder: string[] = []
  const active = new Set<string>()
  const complete = new Set<string>()
  const visit = (id: string): void => {
    if (active.has(id))
      throw new InvalidInputError('predecessorStepIds', '실행 선행 단계에 순환이 있다.')
    if (complete.has(id)) return
    active.add(id)
    for (const predecessor of byId.get(id)!.predecessorStepIds) visit(predecessor)
    active.delete(id)
    complete.add(id)
    executionOrder.push(id)
  }
  model.steps.forEach((step) => visit(step.id))
  const sources = new Set<string>()
  const used = new Map<string, Decimal>()
  for (const capacity of model.capacities) {
    assertOperatingIdentifier(capacity.capacitySourceId, 'capacitySourceId')
    assertOperatingIdentifier(capacity.roleId, 'roleId')
    nonnegativeOperatingDecimal(capacity.availableMinutes, 'availableMinutes')
    if (sources.has(capacity.capacitySourceId))
      throw new InvalidInputError('capacitySourceId', '같은 사람의 원천 용량을 복제할 수 없다.')
    sources.add(capacity.capacitySourceId)
  }
  const assignments = new Set<string>()
  for (const assignment of model.assignments) {
    const capacity = model.capacities.find((entry) => entry.id === assignment.capacityId)
    const step = byId.get(assignment.stepId)
    const key = JSON.stringify([assignment.capacityId, assignment.stepId])
    if (!capacity || !step || capacity.roleId !== step.roleId || assignments.has(key))
      throw new InvalidInputError(
        'assignments',
        '단계와 용량의 역할이 일치하고 배정이 중복되지 않아야 한다.',
      )
    assignments.add(key)
    const total = (used.get(capacity.id) ?? Decimal.ZERO).plus(
      nonnegativeOperatingDecimal(assignment.minutes, 'assignment.minutes'),
    )
    if (total.compare(parseEnterpriseDecimal(capacity.availableMinutes)) > 0)
      throw new InvalidInputError('assignments', '배정한 사람 시간이 가용 용량을 초과한다.')
    used.set(capacity.id, total)
  }
  return { executionOrder }
}
