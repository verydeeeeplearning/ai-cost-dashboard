import { isCurrencyCode } from '@/domain/value-objects/money'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from './context'

export const CUSTOMER_REVIEW_REFERENCE_LIMIT = 64
export type CustomerReviewPublicReference =
  | { readonly kind: 'gpu_price'; readonly revisionId: string; readonly entryId: string }
  | { readonly kind: 'benchmark'; readonly revisionId: string; readonly curveId: string }
  | { readonly kind: 'exchange_rate'; readonly revisionId: string; readonly currency: string }

export interface CustomerReviewMissingRequirement {
  readonly key: string
  readonly question: string
  readonly ownerRole: string
  readonly missingReason: string
  readonly requiredFields: readonly string[]
  readonly fixed: null
  readonly disposition: 'required' | 'not_applicable'
  readonly status: 'missing'
}
export interface EmptyCustomerReview {
  readonly id: string
  readonly revisionId: string
  readonly dataMode: 'customer'
  readonly status: 'connection_deferred'
  readonly customerConnection: 'CUSTOMER-01~03'
  readonly derivedFrom: { readonly fixtureRevisionId: string; readonly relationship: 'audit_only' }
  readonly internalValues: Readonly<Record<string, never>>
  readonly observations: readonly never[]
  readonly publicReferences: readonly CustomerReviewPublicReference[]
  readonly requirements: readonly CustomerReviewMissingRequirement[]
  readonly syntheticDependency: false
}
export interface EnterpriseCustomerReview extends EmptyCustomerReview {
  readonly organizationId: string
  readonly schemaVersion: 1
  readonly revisionNo: 1
  readonly parentRevisionId: null
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
  readonly resultState: 'not_evaluated'
}

/** JSON의 허용 필드만 받는다. 데모 내부 개정·금액·권한을 숨은 확장 필드로 운반하지 않는다. */
export function customerReviewObject(
  value: unknown,
  fields: readonly string[],
  field: string,
): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).some((key) => !fields.includes(key))
  )
    throw new InvalidInputError(field, '허용한 고객 검토 구조가 필요하다.')
  return value as Record<string, unknown>
}
function fixedText(value: unknown, field: string): asserts value is string {
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value) ||
    /^(latest|current|head)$/i.test(value) ||
    /^(demo|synthetic|organization):/i.test(value)
  )
    throw new InvalidInputError(field, '공개 자료의 고정 식별자가 필요하다.')
}
export function assertCustomerReviewScope(scope: EnterpriseScope): void {
  customerReviewObject(scope, ['organizationId', 'dataMode'], 'scope')
  assertEnterpriseScope(scope)
  if (scope.dataMode !== 'customer')
    throw new InvalidInputError('dataMode', '새 고객 검토는 customer 모드로만 생성한다.')
}
export function copyCustomerReviewPublicReferences(
  value: unknown,
): CustomerReviewPublicReference[] {
  if (!Array.isArray(value) || value.length > CUSTOMER_REVIEW_REFERENCE_LIMIT)
    throw new InvalidInputError('publicReferences', '허용 범위의 공개 고정 참조가 필요하다.')
  const seen = new Set<string>()
  return value.map((entry) => {
    const row = customerReviewObject(
      entry,
      ['kind', 'revisionId', 'entryId', 'curveId', 'currency'],
      'publicReferences',
    )
    fixedText(row.revisionId, 'revisionId')
    let copy: CustomerReviewPublicReference
    if (row.kind === 'gpu_price') {
      customerReviewObject(entry, ['kind', 'revisionId', 'entryId'], 'publicReferences')
      fixedText(row.entryId, 'entryId')
      copy = { kind: row.kind, revisionId: row.revisionId, entryId: row.entryId }
    } else if (row.kind === 'benchmark') {
      customerReviewObject(entry, ['kind', 'revisionId', 'curveId'], 'publicReferences')
      fixedText(row.curveId, 'curveId')
      copy = { kind: row.kind, revisionId: row.revisionId, curveId: row.curveId }
    } else if (row.kind === 'exchange_rate') {
      customerReviewObject(entry, ['kind', 'revisionId', 'currency'], 'publicReferences')
      if (typeof row.currency !== 'string' || !isCurrencyCode(row.currency))
        throw new InvalidInputError('currency', '명시적인 통화 코드가 필요하다.')
      copy = { kind: row.kind, revisionId: row.revisionId, currency: row.currency }
    } else throw new InvalidInputError('kind', '허용한 공개 참고 종류가 필요하다.')
    const key = JSON.stringify(copy)
    if (seen.has(key))
      throw new InvalidInputError('publicReferences', '같은 고정 참조를 중복 복제할 수 없다.')
    seen.add(key)
    return copy
  })
}
export function assertEmptyCustomerReview(value: EmptyCustomerReview): void {
  assertEnterpriseUuid(value.id, 'id')
  assertEnterpriseUuid(value.revisionId, 'revisionId')
  if (
    value.id.toLowerCase() === value.revisionId.toLowerCase() ||
    value.dataMode !== 'customer' ||
    value.status !== 'connection_deferred' ||
    value.customerConnection !== 'CUSTOMER-01~03' ||
    value.syntheticDependency !== false
  )
    throw new InvalidInputError('customerReview', '새 ID와 보류 상태의 빈 고객 검토가 필요하다.')
  customerReviewObject(value.derivedFrom, ['fixtureRevisionId', 'relationship'], 'derivedFrom')
  if (
    !/^DEMO-(PF-Q4|B-CASH|OPS-MONTH|P-PRODUCT)-r1$/.test(value.derivedFrom.fixtureRevisionId) ||
    value.derivedFrom.relationship !== 'audit_only'
  )
    throw new InvalidInputError('derivedFrom', '예시 출처는 감사 전용 참조로만 보존한다.')
  customerReviewObject(value.internalValues, [], 'internalValues')
  if (!Array.isArray(value.observations) || value.observations.length !== 0)
    throw new InvalidInputError('observations', '고객 관측값을 복제하지 않는다.')
  copyCustomerReviewPublicReferences(value.publicReferences)
  if (
    !Array.isArray(value.requirements) ||
    value.requirements.length === 0 ||
    value.requirements.length > 64
  )
    throw new InvalidInputError('requirements', '필드별 미입수 목록이 필요하다.')
  const keys = new Set<string>()
  for (const need of value.requirements) {
    customerReviewObject(
      need,
      [
        'key',
        'question',
        'ownerRole',
        'missingReason',
        'requiredFields',
        'fixed',
        'disposition',
        'status',
      ],
      'requirements',
    )
    if (
      [need.key, need.question, need.ownerRole, need.missingReason].some(
        (text) => typeof text !== 'string' || text.trim().length === 0 || text.length > 2000,
      ) ||
      need.status !== 'missing' ||
      need.fixed !== null ||
      !['required', 'not_applicable'].includes(need.disposition) ||
      !Array.isArray(need.requiredFields) ||
      need.requiredFields.length === 0 ||
      need.requiredFields.length > 64 ||
      need.requiredFields.some(
        (field: unknown) =>
          typeof field !== 'string' || field.trim().length === 0 || field.length > 200,
      ) ||
      new Set(need.requiredFields).size !== need.requiredFields.length ||
      keys.has(need.key)
    )
      throw new InvalidInputError('requirements', '고객 자료는 미입수와 담당 역할을 유지한다.')
    keys.add(need.key)
  }
}
export function assertEnterpriseCustomerReview(value: EnterpriseCustomerReview): void {
  customerReviewObject(
    value,
    [
      'id',
      'revisionId',
      'dataMode',
      'status',
      'customerConnection',
      'derivedFrom',
      'internalValues',
      'observations',
      'publicReferences',
      'requirements',
      'syntheticDependency',
      'organizationId',
      'schemaVersion',
      'revisionNo',
      'parentRevisionId',
      'createdAt',
      'createdBy',
      'payloadHash',
      'resultState',
    ],
    'customerReview',
  )
  assertCustomerReviewScope({ organizationId: value.organizationId, dataMode: value.dataMode })
  assertEmptyCustomerReview(value)
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  assertEnterpriseUuid(value.createdBy, 'createdBy')
  if (
    value.schemaVersion !== 1 ||
    value.revisionNo !== 1 ||
    value.parentRevisionId !== null ||
    value.resultState !== 'not_evaluated' ||
    !/^[a-f0-9]{64}$/.test(value.payloadHash)
  )
    throw new InvalidInputError(
      'customerReview',
      '실적·성과 승인 전의 불변 고객 입력서가 필요하다.',
    )
}
