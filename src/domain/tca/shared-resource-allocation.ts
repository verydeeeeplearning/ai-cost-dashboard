import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import {
  assertBusinessServiceRevision,
  type BusinessServiceRevision,
} from '@/domain/enterprise/business-service'
import {
  assertResourcePoolRevision,
  summarizeResourceUsage,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import {
  calculatedCost,
  unknownCost,
  sumCosts,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'

export interface FixedSharedResourceAllocation {
  readonly pool: ResourcePoolRevision
  readonly allocation: ResourceAllocationRevision
  readonly services: readonly BusinessServiceRevision[]
  readonly usages?: readonly ResourceUsageRevision[]
}

/** 서비스별 평가와 조직 원천 총액은 별도 값이다. 배부 감소는 절감 근거가 아니다. */
export function reconcileSharedResourceAllocation(fixed: FixedSharedResourceAllocation) {
  const { pool, allocation, services } = fixed
  assertResourcePoolRevision(pool)
  assertEnterpriseRevision(allocation)
  assertSameEnterpriseScope(pool, allocation)
  if (
    pool.schemaVersion !== 1 ||
    allocation.schemaVersion !== 1 ||
    allocation.poolRevisionId.toLowerCase() !== pool.id.toLowerCase()
  )
    throw new InvalidInputError(
      'allocation',
      '지원하는 동일 자원 고정 개정의 배부 정책이 필요하다.',
    )
  const source = pool.costLines.find(
    (line) => line.id.toLowerCase() === allocation.sourceCostLineId.toLowerCase(),
  )
  if (
    !source ||
    source.inclusion !== 'included' ||
    source.includedInEconomicEventId !== null ||
    source.cost.status === 'not_applicable' ||
    pool.costLines.filter(
      (line) =>
        line.id.toLowerCase() === source.id.toLowerCase() ||
        (line.inclusion === 'included' &&
          line.recognitionBasis === source.recognitionBasis &&
          line.economicEventId.toLowerCase() === source.economicEventId.toLowerCase()),
    ).length !== 1
  )
    throw new InvalidInputError(
      'sourceCostLineId',
      '중복·상위 원천 포함이 없는 원금 하나를 고정해야 한다.',
    )
  const byRevision = new Map<string, BusinessServiceRevision>(),
    entities = new Set<string>()
  for (const service of services) {
    assertBusinessServiceRevision(service)
    assertSameEnterpriseScope(pool, service)
    if (
      service.schemaVersion !== 1 ||
      byRevision.has(service.id.toLowerCase()) ||
      entities.has(service.entityId.toLowerCase()) ||
      Date.parse(service.effectivePeriod.start) > Date.parse(pool.period.start) ||
      Date.parse(service.effectivePeriod.end) < Date.parse(pool.period.end) ||
      service.effectivePeriod.timeZone !== pool.period.timeZone
    )
      throw new InvalidInputError(
        'services',
        '고정 업무 개정은 자원 기간·시간대를 포함하며 같은 업무를 중복하지 않아야 한다.',
      )
    byRevision.set(service.id.toLowerCase(), service)
    entities.add(service.entityId.toLowerCase())
  }
  if (
    allocation.recipients.length > 2000 ||
    services.length !== allocation.recipients.length ||
    allocation.recipients.some((row) => !byRevision.has(row.serviceRevisionId.toLowerCase()))
  )
    throw new InvalidInputError(
      'recipients',
      '모든 배부 수신 업무의 고정 개정을 정확히 연결해야 한다.',
    )
  const original = source.cost
  const amount = original.status === 'calculated' ? original.value : original.knownPartial
  // 미산정 원천에서도 정책 자체는 검증하되 내부 검증용 0원을 결과로 반환하지 않는다.
  const split = allocateResourceCost(
    amount ?? Money.zero(pool.currency),
    allocation.recipients.map((row) => ({ id: row.serviceRevisionId, weight: row.weight })),
    allocation.policy,
  )
  const cost = (part: Money): CostValue =>
    original.status === 'calculated'
      ? calculatedCost(part)
      : unknownCost(
          original.reasonCode,
          original.missingFields,
          amount === undefined ? undefined : part,
        )
  const usages = fixed.usages ?? []
  if (usages.some((usage) => !byRevision.has(usage.serviceRevisionId.toLowerCase())))
    throw new InvalidInputError('usages', '사용량도 배부 정책의 같은 고정 업무를 참조해야 한다.')
  const capacity = summarizeResourceUsage(pool, usages)
  return {
    organizationId: pool.organizationId,
    dataMode: pool.dataMode,
    currency: pool.currency,
    period: pool.period,
    poolId: pool.entityId,
    poolRevisionId: pool.id,
    poolHash: pool.payloadHash,
    allocationRevisionId: allocation.id,
    allocationHash: allocation.payloadHash,
    sourceCostLineId: source.id,
    economicEventId: source.economicEventId,
    recognitionBasis: source.recognitionBasis,
    original: source.cost,
    allocations: split.allocations.map((row) => ({
      serviceId: byRevision.get(row.id)!.entityId,
      serviceRevisionId: row.id,
      cost: cost(row.amount),
    })),
    unallocated: cost(split.unallocated),
    capacityStatus: capacity.capacityStatus,
    technicalSloValidated: false as const,
    realizedSavings: false as const,
  }
}

/** 같은 원천·기간·인식 관점의 여러 서비스 평가는 조직 총액에 한 번만 들어간다. */
export function sumSharedResourceOriginals(
  scope: EnterpriseScope,
  fixed: readonly FixedSharedResourceAllocation[],
) {
  const events = new Map<string, ReturnType<typeof reconcileSharedResourceAllocation>>()
  for (const input of fixed) {
    assertSameEnterpriseScope(scope, input.pool)
    const value = reconcileSharedResourceAllocation(input)
    const key = value.economicEventId.toLowerCase(),
      prior = events.get(key)
    if (
      prior &&
      (prior.poolRevisionId.toLowerCase() !== value.poolRevisionId.toLowerCase() ||
        prior.poolHash !== value.poolHash ||
        prior.sourceCostLineId.toLowerCase() !== value.sourceCostLineId.toLowerCase() ||
        prior.allocationRevisionId.toLowerCase() !== value.allocationRevisionId.toLowerCase() ||
        prior.allocationHash !== value.allocationHash)
    )
      throw new InvalidInputError(
        'economicEventId',
        '같은 원천 사건의 서로 다른 고정 개정·배부 관점은 동시에 합산할 수 없다.',
      )
    events.set(key, value)
  }
  const unique = [...events.values()]
  if (
    new Set(unique.map((row) => row.currency)).size > 1 ||
    new Set(unique.map((row) => row.recognitionBasis)).size > 1 ||
    new Set(unique.map((row) => `${row.period.start}/${row.period.end}/${row.period.timeZone}`))
      .size > 1
  )
    throw new InvalidInputError(
      'perspective',
      '같은 통화·기간·인식 관점의 조직 원천만 합산해야 한다.',
    )
  return {
    total: sumCosts(unique.map((row) => row.original)),
    unallocated: sumCosts(unique.map((row) => row.unallocated)),
    economicEventIds: unique.map((row) => row.economicEventId),
    realizedSavings: false as const,
  }
}
