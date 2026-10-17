import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { PresentationCaseContext } from './dtos/presentation-cases'

export function presentationCaseContext(input: PresentationCaseContext): PresentationCaseContext {
  assertEnterpriseScope(input)
  assertEnterpriseUuid(input.sessionId, 'sessionId')
  assertEnterpriseUuid(input.serviceId, 'serviceId')
  if (input.dataMode !== 'demo')
    throw new InvalidInputError('dataMode', '이 검토 공간의 자료 모드를 확인해 주세요.')
  if (!/^CS-[A-J]0[1-6]$/.test(input.catalogKey))
    throw new InvalidInputError('catalogKey', '검토 사례가 올바르지 않습니다.')
  if (!/^enterprise-presentation\/[a-z0-9][a-z0-9-]{0,79}$/.test(input.datasetVersion))
    throw new InvalidInputError('datasetVersion', '자료 버전을 확인해 주세요.')
  return {
    organizationId: input.organizationId.toLowerCase(),
    dataMode: 'demo',
    sessionId: input.sessionId.toLowerCase(),
    datasetVersion: input.datasetVersion,
    catalogKey: input.catalogKey,
    serviceId: input.serviceId.toLowerCase(),
  }
}

export function presentationCaseReferenceKey(input: PresentationCaseContext, name: string): string {
  const context = presentationCaseContext(input)
  if (!/^[a-z][a-zA-Z0-9:-]{0,99}$/.test(name))
    throw new InvalidInputError('referenceName', '저장 참조 이름을 확인해 주세요.')
  return [
    'enterprise-presentation-ref/1',
    context.organizationId,
    context.dataMode,
    context.sessionId,
    context.datasetVersion,
    context.serviceId,
    context.catalogKey,
    name,
  ]
    .map(encodeURIComponent)
    .join(':')
}
