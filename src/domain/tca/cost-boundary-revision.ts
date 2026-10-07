import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  type EnterpriseRevision,
} from '@/domain/enterprise/revision'
import { isCurrencyCode } from '@/domain/value-objects/money'

export const TCA_CATEGORIES = [
  'model_api',
  'ai_seats',
  'compute',
  'facility_energy',
  'data_search',
  'platform',
  'personnel',
  'security_controls',
  'model_development',
  'change_management',
  'maintenance_support',
] as const
export type TcaCategory = (typeof TCA_CATEGORIES)[number]
export type TcaRecognitionBasis = 'nominal_cash' | 'period_cost'
export interface CostBoundaryRevision extends EnterpriseScope, EnterpriseRevision {
  readonly target:
    | { readonly type: 'service'; readonly serviceId: string; readonly serviceRevisionId: string }
    | {
        readonly type: 'project'
        readonly projectId: string
        readonly workloadIds: readonly string[]
      }
  readonly period: EnterprisePeriod
  readonly reportingCurrency: string
  readonly recognitionBasis: TcaRecognitionBasis
  readonly taxonomyVersion: 'tca-taxonomy/1'
  readonly taxPolicy: 'exclude' | 'include_nonrecoverable' | 'reported'
  readonly fxPolicyRevisionId: string | null
  readonly allocationPolicyRevisionId: string | null
  readonly categoryScope: readonly {
    readonly categoryId: TcaCategory
    readonly status: 'included' | 'excluded' | 'not_applicable' | 'unknown'
    readonly reason: string | null
    readonly ownerRole: string
  }[]
  readonly expectedInputs: readonly {
    readonly key: string
    readonly categoryId: TcaCategory
    readonly required: boolean
  }[]
}
export function assertCostBoundaryRevision(boundary: CostBoundaryRevision): void {
  assertEnterpriseScope(boundary)
  assertEnterpriseRevision(boundary)
  assertEnterprisePeriod(boundary.period)
  if (
    boundary.schemaVersion !== 1 ||
    boundary.taxonomyVersion !== 'tca-taxonomy/1' ||
    !isCurrencyCode(boundary.reportingCurrency) ||
    !['nominal_cash', 'period_cost'].includes(boundary.recognitionBasis) ||
    !['exclude', 'include_nonrecoverable', 'reported'].includes(boundary.taxPolicy)
  )
    throw new InvalidInputError(
      'boundary',
      '비용 경계의 형식·분류·통화·인식·세금 정책이 유효해야 한다.',
    )
  if (boundary.target.type === 'service')
    assertEnterpriseRevisionRef({
      entityId: boundary.target.serviceId,
      revisionId: boundary.target.serviceRevisionId,
    })
  else if (boundary.target.type === 'project') {
    assertEnterpriseUuid(boundary.target.projectId, 'projectId')
    const ids = new Set<string>()
    for (const id of boundary.target.workloadIds) {
      assertEnterpriseUuid(id, 'workloadIds')
      if (ids.has(id.toLowerCase()))
        throw new InvalidInputError('workloadIds', '업무를 중복 지정할 수 없다.')
      ids.add(id.toLowerCase())
    }
  } else throw new InvalidInputError('target', '고정 업무 또는 프로젝트 범위가 필요하다.')
  for (const field of ['fxPolicyRevisionId', 'allocationPolicyRevisionId'] as const)
    if (boundary[field] !== null) assertEnterpriseUuid(boundary[field], field)
  const categories = new Set<string>()
  for (const category of boundary.categoryScope) {
    if (
      !TCA_CATEGORIES.includes(category.categoryId) ||
      categories.has(category.categoryId) ||
      !['included', 'excluded', 'not_applicable', 'unknown'].includes(category.status)
    )
      throw new InvalidInputError('categoryScope', '분류와 포함 상태는 중복 없이 지정해야 한다.')
    categories.add(category.categoryId)
    if (
      typeof category.ownerRole !== 'string' ||
      category.ownerRole.trim().length === 0 ||
      category.ownerRole.length > 200
    )
      throw new InvalidInputError('ownerRole', '경계를 확인할 담당 역할이 필요하다.')
    if (
      (category.status === 'excluded' || category.status === 'not_applicable') &&
      (typeof category.reason !== 'string' || category.reason.trim().length === 0)
    )
      throw new InvalidInputError('reason', '제외 또는 적용 불가에는 사유가 필요하다.')
  }
  const inputs = new Set<string>()
  for (const input of boundary.expectedInputs) {
    if (
      typeof input.key !== 'string' ||
      input.key.trim().length === 0 ||
      input.key.length > 200 ||
      inputs.has(input.key) ||
      !TCA_CATEGORIES.includes(input.categoryId) ||
      typeof input.required !== 'boolean'
    )
      throw new InvalidInputError(
        'expectedInputs',
        '필요한 입력의 이름·분류·필수 여부가 유효해야 한다.',
      )
    inputs.add(input.key)
    if (
      !boundary.categoryScope.some(
        (category) => category.categoryId === input.categoryId && category.status === 'included',
      )
    )
      throw new InvalidInputError('expectedInputs', '필요 입력은 포함한 분류에 연결해야 한다.')
  }
}
