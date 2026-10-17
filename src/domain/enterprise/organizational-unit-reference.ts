import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from './context'

export interface OrganizationalUnitReference extends EnterpriseScope {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly referenceVersion: string
  readonly createdBy: string
  readonly createdAt: string
}

export function assertOrganizationalUnitReference(value: OrganizationalUnitReference): void {
  assertEnterpriseScope(value)
  assertEnterpriseUuid(value.id, 'organizationalUnitId')
  assertEnterpriseUuid(value.createdBy, 'createdBy')
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  if (!/^[a-z][a-z0-9_-]{0,79}$/.test(value.key))
    throw new InvalidInputError('key', '부서 참조의 key를 확인해 주세요.')
  if (!value.name.trim() || value.name.length > 100)
    throw new InvalidInputError('name', '부서 이름은 1~100자여야 합니다.')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.:-]{0,159}$/.test(value.referenceVersion))
    throw new InvalidInputError('referenceVersion', '부서 참조 버전을 확인해 주세요.')
}
