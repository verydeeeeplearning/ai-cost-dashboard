import { InvalidInputError } from '@/domain/errors/domain-error'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { assertUniqueEnterpriseUuids, type BusinessService } from './business-service'

export type Portfolio = BusinessService
export interface PortfolioChoice {
  readonly id: string
  readonly caseRevisionId: string
  readonly alternativeRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly startsAt: string
  readonly readyAt: string | null
  readonly scale: string
  readonly laborRoleId: string
  readonly required: boolean
  readonly dependsOnChoiceIds: readonly string[]
  readonly exclusiveGroupId: string | null
  readonly resourceUsageRevisionIds: readonly string[]
}
export type PortfolioMoneyConstraint = {
  [Kind in 'cash' | 'period_cost' | 'commitment']: {
    readonly id: string
    readonly kind: Kind
    readonly period: EnterprisePeriod
    readonly limit: Money | null
    readonly costScope?: 'full_tca' | 'direct_only'
  }
}['cash' | 'period_cost' | 'commitment']
export type PortfolioConstraint =
  | PortfolioMoneyConstraint
  | {
      readonly id: string
      readonly kind: 'human_minutes'
      readonly period: EnterprisePeriod
      readonly roleId: string
      readonly limit: string | null
    }
  | { readonly id: string; readonly kind: 'capacity'; readonly poolRevisionId: string }
  | {
      readonly id: string
      readonly kind: 'quality'
      readonly choiceId: string
      readonly minimumRatio: string | null
    }

export interface PortfolioRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly purpose: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly baselineRevisionId: string | null
  readonly choices: readonly PortfolioChoice[]
  readonly selectedChoiceIds: readonly string[]
  readonly resourcePoolRevisionIds: readonly string[]
  readonly constraints: readonly PortfolioConstraint[]
}

export function assertPortfolioRevision(portfolio: PortfolioRevision): void {
  assertEnterpriseRevision(portfolio)
  assertSameEnterpriseScope(portfolio, portfolio)
  assertEnterprisePeriod(portfolio.period)
  Money.zero(portfolio.currency)
  if (!portfolio.name.trim() || !portfolio.purpose.trim() || portfolio.choices.length > 1000)
    throw new InvalidInputError('portfolio', '목적·이름과 지원 후보 수가 필요하다.')
  if (portfolio.baselineRevisionId !== null)
    assertEnterpriseUuid(portfolio.baselineRevisionId, 'baselineRevisionId')
  assertUniqueEnterpriseUuids(portfolio.selectedChoiceIds, 'selectedChoiceIds')
  assertUniqueEnterpriseUuids(portfolio.resourcePoolRevisionIds, 'resourcePoolRevisionIds')
  assertUniqueEnterpriseUuids(
    portfolio.choices.map((choice) => choice.id),
    'choices',
  )
  const choiceIds = new Set(portfolio.choices.map((choice) => choice.id.toLowerCase()))
  const selected = new Set(portfolio.selectedChoiceIds.map((id) => id.toLowerCase()))
  for (const id of selected)
    if (!choiceIds.has(id))
      throw new InvalidInputError('selectedChoiceIds', '선택은 고정 후보 목록 안이어야 한다.')
  const cases = new Set<string>(),
    groups = new Set<string>()
  for (const choice of portfolio.choices) {
    for (const field of ['caseRevisionId', 'alternativeRevisionId', 'evaluationRunId'] as const)
      assertEnterpriseUuid(choice[field], field)
    if (
      !/^[a-f0-9]{64}$/.test(choice.evaluationFingerprint) ||
      !choice.laborRoleId.trim() ||
      typeof choice.required !== 'boolean' ||
      !parseEnterpriseDecimal(choice.scale).isPositive()
    )
      throw new InvalidInputError('choice', '고정 평가·양의 규모·인력 역할·필수 여부가 필요하다.')
    assertEnterpriseTimestamp(choice.startsAt, 'startsAt')
    assertUniqueEnterpriseUuids(choice.dependsOnChoiceIds, 'dependsOnChoiceIds')
    assertUniqueEnterpriseUuids(choice.resourceUsageRevisionIds, 'resourceUsageRevisionIds')
    if (choice.readyAt !== null) {
      assertEnterpriseTimestamp(choice.readyAt, 'readyAt')
      if (Date.parse(choice.readyAt) < Date.parse(choice.startsAt))
        throw new InvalidInputError('readyAt', '가용 시점은 시작 이전일 수 없다.')
    }
    for (const id of choice.dependsOnChoiceIds)
      if (!choiceIds.has(id.toLowerCase()) || id.toLowerCase() === choice.id.toLowerCase())
        throw new InvalidInputError('dependsOnChoiceIds', '실행 선행은 다른 고정 후보여야 한다.')
    if (selected.has(choice.id.toLowerCase())) {
      if (
        cases.has(choice.caseRevisionId.toLowerCase()) ||
        (choice.exclusiveGroupId !== null && groups.has(choice.exclusiveGroupId))
      )
        throw new InvalidInputError(
          'selectedChoiceIds',
          '같은 안건의 대안 또는 상호 배타 후보를 함께 선택할 수 없다.',
        )
      cases.add(choice.caseRevisionId.toLowerCase())
      if (choice.exclusiveGroupId !== null) groups.add(choice.exclusiveGroupId)
    }
  }
  const visited = new Set<string>(),
    active = new Set<string>()
  const visit = (id: string) => {
    if (active.has(id))
      throw new InvalidInputError('dependsOnChoiceIds', '실행 선행에 순환이 있다.')
    if (visited.has(id)) return
    active.add(id)
    for (const parent of portfolio.choices.find((choice) => choice.id.toLowerCase() === id)!
      .dependsOnChoiceIds)
      visit(parent.toLowerCase())
    active.delete(id)
    visited.add(id)
  }
  for (const id of choiceIds) visit(id)
  assertUniqueEnterpriseUuids(
    portfolio.constraints.map((constraint) => constraint.id),
    'constraints',
  )
  for (const constraint of portfolio.constraints) {
    if (
      constraint.kind === 'cash' ||
      constraint.kind === 'period_cost' ||
      constraint.kind === 'commitment'
    ) {
      assertEnterprisePeriod(constraint.period)
      if (
        constraint.costScope !== undefined &&
        !['full_tca', 'direct_only'].includes(constraint.costScope)
      )
        throw new InvalidInputError('costScope', '예산의 비교 원가 범위를 명시해야 한다.')
      if (
        constraint.limit !== null &&
        (constraint.limit.currency !== portfolio.currency || constraint.limit.isNegative())
      )
        throw new InvalidInputError('limit', '예산 한도는 동일 통화의 0 이상 금액이어야 한다.')
    } else if (constraint.kind === 'human_minutes') {
      assertEnterprisePeriod(constraint.period)
      if (
        !constraint.roleId.trim() ||
        (constraint.limit !== null && parseEnterpriseDecimal(constraint.limit).isNegative())
      )
        throw new InvalidInputError('limit', '역할별 인력 한도는 0 이상이어야 한다.')
    } else if (constraint.kind === 'capacity') {
      assertEnterpriseUuid(constraint.poolRevisionId, 'poolRevisionId')
      if (
        !portfolio.resourcePoolRevisionIds.some(
          (id) => id.toLowerCase() === constraint.poolRevisionId.toLowerCase(),
        )
      )
        throw new InvalidInputError('poolRevisionId', '용량 제약은 고정 자원에 있어야 한다.')
    } else if (constraint.kind === 'quality') {
      if (
        !choiceIds.has(constraint.choiceId.toLowerCase()) ||
        (constraint.minimumRatio !== null &&
          (parseEnterpriseDecimal(constraint.minimumRatio).isNegative() ||
            parseEnterpriseDecimal(constraint.minimumRatio).compare(DecimalOne) > 0))
      )
        throw new InvalidInputError('minimumRatio', '품질 기준과 고정 후보를 확인해야 한다.')
    } else throw new InvalidInputError('constraint', '지원하지 않는 제약이다.')
  }
}
const DecimalOne = parseEnterpriseDecimal('1')
