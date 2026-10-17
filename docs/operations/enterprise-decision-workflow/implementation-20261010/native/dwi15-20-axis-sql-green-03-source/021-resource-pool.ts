import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { type CostValue, calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseQuantity,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  assertSameEnterpriseQuantityBasis,
  type EnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseQuantity,
  type EnterpriseQuantityUnit,
  ENTERPRISE_RECOGNITION_BASES,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseProvenance,
  type EnterpriseRevision,
} from './revision'
import { type BusinessService } from './business-service'
import {
  assertEnterpriseCostValue,
  sameEnterprisePeriod,
  type EnterpriseEconomicCostLine,
} from './alternative'

export type ResourcePool = BusinessService
export interface ResourceDependency extends EnterpriseScope {
  readonly fromRevisionId: string
  readonly toRevisionId: string
  readonly kind: 'reference' | 'execution_prerequisite'
}
/** 일반 상호 참조는 허용하며 실제 실행 선행의 순환만 거부합니다. */
export function assertResourceDependencies(
  scope: EnterpriseScope,
  edges: readonly ResourceDependency[],
): void {
  assertSameEnterpriseScope(scope, scope)
  const graph = new Map<string, string[]>(),
    keys = new Set<string>()
  for (const edge of edges) {
    assertSameEnterpriseScope(scope, edge)
    assertEnterpriseUuid(edge.fromRevisionId, 'fromRevisionId')
    assertEnterpriseUuid(edge.toRevisionId, 'toRevisionId')
    if (!['reference', 'execution_prerequisite'].includes(edge.kind))
      throw new InvalidInputError('dependency.kind', '참조와 실행 선행을 구분해야 한다.')
    const from = edge.fromRevisionId.toLowerCase(),
      to = edge.toRevisionId.toLowerCase(),
      key = `${edge.kind}:${from}:${to}`
    if (keys.has(key))
      throw new InvalidInputError('dependencies', '같은 의존 간선을 두 번 선언할 수 없다.')
    keys.add(key)
    if (edge.kind === 'execution_prerequisite') graph.set(from, [...(graph.get(from) ?? []), to])
  }
  const done = new Set<string>(),
    active = new Set<string>()
  const visit = (id: string) => {
    if (active.has(id)) throw new InvalidInputError('dependencies', '실행 선행에 순환이 있다.')
    if (done.has(id)) return
    active.add(id)
    for (const target of graph.get(id) ?? []) visit(target)
    active.delete(id)
    done.add(id)
  }
  for (const id of graph.keys()) visit(id)
}
export interface ResourcePoolRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly lifecycle: 'planned' | 'available' | 'retired'
  readonly kind: 'gpu' | 'api_commitment' | 'software' | 'support'
  readonly period: EnterprisePeriod
  readonly unit: EnterpriseQuantityUnit
  readonly populationId: string
  readonly capacity: EnterpriseQuantity | null
  readonly currency: string
  readonly costLines: readonly EnterpriseEconomicCostLine[]
}
export interface ResourceUsageRevision extends EnterpriseScope, EnterpriseRevision {
  readonly poolRevisionId: string
  readonly serviceRevisionId: string
  readonly sourceUsageId: string
  readonly kind: 'demand' | 'reservation' | 'actual'
  readonly quantity: EnterpriseQuantity
}

export function assertResourcePoolRevision(pool: ResourcePoolRevision): void {
  assertEnterpriseRevision(pool)
  assertSameEnterpriseScope(pool, pool)
  assertEnterprisePeriod(pool.period)
  const basis = {
    value: '0',
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period,
  }
  assertEnterpriseQuantity(basis)
  Money.zero(pool.currency)
  if (
    !pool.name.trim() ||
    !['planned', 'available', 'retired'].includes(pool.lifecycle) ||
    !['gpu', 'api_commitment', 'software', 'support'].includes(pool.kind)
  )
    throw new InvalidInputError('pool', '자원 이름·유형·가용 상태가 필요하다.')
  if (pool.capacity !== null) assertSameEnterpriseQuantityBasis(basis, pool.capacity)
  for (const line of pool.costLines) {
    assertEnterpriseUuid(line.id, 'costLine.id')
    assertEnterpriseUuid(line.economicEventId, 'economicEventId')
    assertEnterpriseProvenance(line.provenance)
    if (
      !line.sourceLineKey.trim() ||
      !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) ||
      !['included', 'excluded', 'unknown'].includes(line.inclusion) ||
      (line.inclusion === 'excluded' && !line.exclusionReason?.trim())
    )
      throw new InvalidInputError(
        'costLine',
        '공유 원천의 비용 기준·포함·제외 사유를 확인해야 한다.',
      )
    if (line.includedInEconomicEventId !== null)
      assertEnterpriseUuid(line.includedInEconomicEventId, 'includedInEconomicEventId')
    assertEnterpriseCostValue(line.cost, pool.currency)
    if (!sameEnterprisePeriod(pool.period, line.period))
      throw new InvalidInputError('cost.period', '원천 비용의 기간이 자원 기간과 다르다.')
  }
}

export function summarizeResourceUsage(
  pool: ResourcePoolRevision,
  usages: readonly ResourceUsageRevision[],
) {
  assertResourcePoolRevision(pool)
  const basis = {
    value: '0',
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period,
  }
  const totals: Record<ResourceUsageRevision['kind'], Decimal | null> = {
    demand: null,
    reservation: null,
    actual: null,
  }
  const sourceIds = new Set<string>(),
    revisions = new Set<string>()
  for (const usage of usages) {
    assertEnterpriseRevision(usage)
    assertSameEnterpriseScope(pool, usage)
    assertEnterpriseUuid(usage.serviceRevisionId, 'serviceRevisionId')
    assertEnterpriseUuid(usage.sourceUsageId, 'sourceUsageId')
    if (
      usage.poolRevisionId.toLowerCase() !== pool.id.toLowerCase() ||
      !['demand', 'reservation', 'actual'].includes(usage.kind)
    )
      throw new InvalidInputError('usage', '같은 자원 개정의 수요·예약·실사용 구분이 필요하다.')
    assertSameEnterpriseQuantityBasis(basis, usage.quantity)
    const source = `${usage.kind}:${usage.sourceUsageId.toLowerCase()}`
    if (sourceIds.has(source) || revisions.has(usage.id.toLowerCase()))
      throw new InvalidInputError('usage', '같은 원천 사용을 두 번 집계할 수 없다.')
    sourceIds.add(source)
    revisions.add(usage.id.toLowerCase())
    totals[usage.kind] = (totals[usage.kind] ?? Decimal.ZERO).plus(
      Decimal.parse(usage.quantity.value),
    )
  }
  const capacity = pool.capacity === null ? null : Decimal.parse(pool.capacity.value)
  return {
    ...totals,
    capacity,
    utilization:
      totals.actual === null ||
      capacity === null ||
      capacity.isZero() ||
      pool.lifecycle !== 'available'
        ? null
        : totals.actual.dividedBy(capacity),
    capacityStatus:
      pool.lifecycle !== 'available' || capacity === null || totals.demand === null
        ? ('unknown' as const)
        : totals.demand.compare(capacity) > 0
          ? ('violated' as const)
          : ('feasible' as const),
    technicalSloValidated: false as const,
  }
}

/** 원천 제거 가능 금액만 회피액입니다. 배부액 감소를 조직 절감으로 사용하지 않습니다. */
export function organizationCostAfterRemoval(
  scope: EnterpriseScope,
  currency: string,
  direct: readonly (EnterpriseScope & {
    readonly id: string
    readonly cost: Money
    readonly removed: boolean
    readonly removable: boolean | null
  })[],
  shared: readonly (EnterpriseScope & { readonly id: string; readonly cost: Money })[],
) {
  assertSameEnterpriseScope(scope, scope)
  const sourceIds = new Set<string>()
  for (const item of [...direct, ...shared]) {
    assertSameEnterpriseScope(scope, item)
    assertEnterpriseUuid(item.id, 'economicEventId')
    if (sourceIds.has(item.id.toLowerCase()))
      throw new InvalidInputError('economicEventId', '같은 조직 원천을 두 번 집계할 수 없다.')
    sourceIds.add(item.id.toLowerCase())
  }
  const all = [...direct.map((item) => item.cost), ...shared.map((item) => item.cost)]
  const before = all.reduce((total, cost) => total.plus(cost), Money.zero(currency))
  let knownAvoided = Money.zero(currency),
    unknown = false
  const ids = new Set<string>()
  for (const item of direct) {
    if (ids.has(item.id))
      throw new InvalidInputError('direct', '같은 직접 원천을 두 번 계산할 수 없다.')
    ids.add(item.id)
    if (item.removed && item.removable === null) unknown = true
    if (item.removed && item.removable === true) knownAvoided = knownAvoided.plus(item.cost)
  }
  const knownRemaining = [
    ...direct.filter((item) => !item.removed || item.removable === false).map((item) => item.cost),
    ...shared.map((item) => item.cost),
  ].reduce((total, cost) => total.plus(cost), Money.zero(currency))
  const avoided: CostValue = unknown
    ? unknownCost('REMOVAL_TERMS_UNCONFIRMED', ['removable'], knownAvoided)
    : calculatedCost(knownAvoided)
  return {
    before,
    after: unknown
      ? unknownCost('REMOVAL_TERMS_UNCONFIRMED', ['removable'], knownRemaining)
      : calculatedCost(before.minus(knownAvoided)),
    avoided,
  }
}
