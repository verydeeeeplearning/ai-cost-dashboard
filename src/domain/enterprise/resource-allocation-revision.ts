import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseUuid, assertSameEnterpriseScope } from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import type { EnterpriseScope } from './context'
import type { ResourcePoolRevision } from './resource-pool'
import { allocateResourceCost } from './resource-allocation'

/** 원천 비용은 자원 개정에 한 번만 보존하며 배부는 그 원천의 별도 고정 정책입니다. */
export interface ResourceAllocationRevision extends EnterpriseScope, EnterpriseRevision {
  readonly poolRevisionId: string
  readonly sourceCostLineId: string
  readonly policy: { readonly kind: 'fixed_ratio' | 'weighted'; readonly minorUnit: string }
  readonly recipients: readonly { readonly serviceRevisionId: string; readonly weight: string }[]
}
export function evaluateResourceAllocation(
  revision: ResourceAllocationRevision,
  pool: ResourcePoolRevision,
) {
  assertEnterpriseRevision(revision)
  assertSameEnterpriseScope(revision, pool)
  assertEnterpriseUuid(revision.poolRevisionId)
  assertEnterpriseUuid(revision.sourceCostLineId)
  const line = pool.costLines.find(
    (line) => line.id.toLowerCase() === revision.sourceCostLineId.toLowerCase(),
  )
  if (
    revision.poolRevisionId.toLowerCase() !== pool.id.toLowerCase() ||
    !line ||
    line.inclusion !== 'included' ||
    line.cost.status !== 'calculated'
  )
    throw new InvalidInputError(
      'sourceCostLineId',
      '확정된 동일 자원 개정의 포함 원천 비용이 필요합니다.',
    )
  return allocateResourceCost(
    line.cost.value,
    revision.recipients.map((recipient) => ({
      id: recipient.serviceRevisionId,
      weight: recipient.weight,
    })),
    revision.policy,
  )
}
