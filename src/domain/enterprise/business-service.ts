import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'

export interface BusinessService extends EnterpriseScope {
  readonly id: string
  readonly currentRevisionId: string | null
  readonly generation: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: string
  readonly archivedAt: string | null
}

export interface BusinessServiceRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly purpose: string
  readonly ownerRole: string
  readonly organizationalUnitId: string | null
  readonly consumerScope: string
  readonly lifecycleState: 'proposed' | 'active' | 'suspended' | 'retired'
  readonly effectivePeriod: EnterprisePeriod
  readonly outcomeDefinitionRevisionIds: readonly string[]
  readonly operatingModelRevisionId: string | null
  readonly requirementRevisionId: string | null
}

export function assertEnterpriseText(value: string, field: string, maxLength = 200): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength)
    throw new InvalidInputError(field, `필수 문장은 1~${maxLength}자여야 한다.`)
}

export function assertOptionalEnterpriseUuid(value: string | null, field: string): void {
  if (value !== null) assertEnterpriseUuid(value, field)
}

export function assertUniqueEnterpriseUuids(values: readonly string[], field: string): void {
  const ids = new Set<string>()
  for (const id of values) {
    assertEnterpriseUuid(id, field)
    if (ids.has(id.toLowerCase()))
      throw new InvalidInputError(field, '같은 UUID를 중복 참조할 수 없다.')
    ids.add(id.toLowerCase())
  }
}

export function assertBusinessService(service: BusinessService): void {
  assertEnterpriseScope(service)
  assertEnterpriseUuid(service.id, 'id')
  assertOptionalEnterpriseUuid(service.currentRevisionId, 'currentRevisionId')
  if (
    !Number.isSafeInteger(service.generation) ||
    service.generation < 0 ||
    (service.currentRevisionId === null ? service.generation !== 0 : service.generation === 0)
  )
    throw new InvalidInputError(
      'generation',
      '초기 identity는 generation 0이며 head가 있으면 양의 generation이 필요하다.',
    )
  if (service.currentRevisionId?.toLowerCase() === service.id.toLowerCase())
    throw new InvalidInputError('currentRevisionId', '영속 ID를 개정 ID로 사용할 수 없다.')
  assertEnterpriseTimestamp(service.createdAt, 'createdAt')
  assertEnterpriseTimestamp(service.updatedAt, 'updatedAt')
  if (Date.parse(service.updatedAt) < Date.parse(service.createdAt))
    throw new InvalidInputError('updatedAt', '갱신 시각은 생성 시각보다 앞설 수 없다.')
  assertEnterpriseUuid(service.createdBy, 'createdBy')
  if (service.archivedAt !== null) {
    assertEnterpriseTimestamp(service.archivedAt, 'archivedAt')
    if (Date.parse(service.archivedAt) < Date.parse(service.createdAt))
      throw new InvalidInputError('archivedAt', '보관 시각은 생성 시각보다 앞설 수 없다.')
  }
}

export function assertBusinessServiceRevision(revision: BusinessServiceRevision): void {
  assertEnterpriseScope(revision)
  assertEnterpriseRevision(revision)
  assertEnterpriseText(revision.name, 'name', 100)
  assertEnterpriseText(revision.purpose, 'purpose', 2000)
  assertEnterpriseText(revision.ownerRole, 'ownerRole')
  assertEnterpriseText(revision.consumerScope, 'consumerScope', 1000)
  assertEnterprisePeriod(revision.effectivePeriod)
  assertOptionalEnterpriseUuid(revision.organizationalUnitId, 'organizationalUnitId')
  assertOptionalEnterpriseUuid(revision.operatingModelRevisionId, 'operatingModelRevisionId')
  assertOptionalEnterpriseUuid(revision.requirementRevisionId, 'requirementRevisionId')
  assertUniqueEnterpriseUuids(revision.outcomeDefinitionRevisionIds, 'outcomeDefinitionRevisionIds')
  if (!['proposed', 'active', 'suspended', 'retired'].includes(revision.lifecycleState))
    throw new InvalidInputError('lifecycleState', '업무 생애 상태가 유효하지 않다.')
  if (
    revision.lifecycleState === 'active' &&
    (revision.requirementRevisionId === null || revision.outcomeDefinitionRevisionIds.length === 0)
  )
    throw new InvalidInputError(
      'requirementRevisionId',
      '활성 업무에는 고정 요구 조건과 결과 정의가 필요하다.',
    )
}
