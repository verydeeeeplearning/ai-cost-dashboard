import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { ServiceWorkloadBindingRevision } from '@/domain/enterprise/service-workload-binding'
import type { CostBoundaryRevision } from './cost-boundary-revision'
import type { LegacyPlanProjectionRecord, LegacyPlanProjectionRow } from './legacy-plan-projection'

export const LEGACY_SERVICE_ALLOCATION_TAG = 'legacy-service-bindings/1'
export interface LegacyServiceAllocationPin {
  readonly revisionId: string
  readonly hash: string
}
export interface LegacyServiceAllocation {
  readonly share: string
  readonly bindings: readonly LegacyServiceAllocationPin[]
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
const bindingTag = new RegExp('^legacy-service-binding/(' + uuid + ')/([a-f0-9]{64})$')
const fail = () =>
  new InvalidInputError('serviceMapping', '고정 업무 매핑·동일 분할 비중·기간을 확인해야 합니다.')

/** tags도 비용 행 payloadHash에 포함된다. 일반 임의 tag는 typed 매핑 증명으로 사용하지 않는다. */
export function readLegacyServiceAllocation(
  tags: readonly string[],
): LegacyServiceAllocation | null {
  const tagged = tags.filter((tag) => tag.startsWith('legacy-service-'))
  if (tagged.length === 0) return null
  if (tagged.filter((tag) => tag === LEGACY_SERVICE_ALLOCATION_TAG).length !== 1) throw fail()
  const shares = tagged.filter((tag) => tag.startsWith('legacy-service-share/'))
  if (shares.length !== 1) throw fail()
  const share = shares[0]!.slice('legacy-service-share/'.length)
  const value = Decimal.parse(share)
  if (!value.isPositive() || value.compare(Decimal.ONE) > 0 || value.toString() !== share)
    throw fail()
  const bindings = tagged.flatMap((tag) => {
    const m = bindingTag.exec(tag)
    return m ? [{ revisionId: m[1]!, hash: m[2]! }] : []
  })
  if (
    bindings.length === 0 ||
    tagged.length !== bindings.length + 2 ||
    new Set(bindings.map((pin) => pin.revisionId)).size !== bindings.length
  )
    throw fail()
  return { share, bindings }
}

export function legacyServiceAllocation(
  projection: LegacyPlanProjectionRecord,
  row: LegacyPlanProjectionRow,
  boundary: CostBoundaryRevision,
  bindings: readonly ServiceWorkloadBindingRevision[],
): LegacyServiceAllocation {
  assertSameEnterpriseScope(projection, boundary)
  if (boundary.target.type !== 'service' || bindings.length !== row.projectWorkloadIds.length)
    throw fail()
  const target = boundary.target
  let common: Decimal | null = null
  const pins: LegacyServiceAllocationPin[] = []
  for (const workloadId of row.projectWorkloadIds) {
    const matches = bindings.filter((b) => same(b.projectWorkloadId, workloadId))
    if (matches.length !== 1) throw fail()
    const b = matches[0]!
    assertSameEnterpriseScope(b, projection)
    if (
      !same(b.projectId, projection.projectId) ||
      !same(b.scenarioRevisionId, projection.scenarioRevisionId) ||
      Date.parse(b.createdAt) > Date.parse(projection.createdAt) ||
      b.sourceQuantity.period.timeZone !== row.servicePeriod.timeZone ||
      Date.parse(b.sourceQuantity.period.start) > Date.parse(row.servicePeriod.start) ||
      Date.parse(b.sourceQuantity.period.end) < Date.parse(row.servicePeriod.end)
    )
      throw fail()
    const allocations = b.allocations.filter(
      (a) =>
        same(a.serviceId, target.serviceId) && same(a.serviceRevisionId, target.serviceRevisionId),
    )
    if (allocations.length !== 1) throw fail()
    const share = Decimal.parse(allocations[0]!.share)
    if (!share.isPositive() || share.compare(Decimal.ONE) > 0 || (common && !common.equals(share)))
      throw fail()
    common = share
    pins.push({ revisionId: b.id.toLowerCase(), hash: b.payloadHash })
  }
  if (!common) throw fail()
  return {
    share: common.toString(),
    bindings: pins.toSorted((a, b) => a.revisionId.localeCompare(b.revisionId)),
  }
}
export function legacyServiceAllocationTags(pin: LegacyServiceAllocation): readonly string[] {
  return [
    LEGACY_SERVICE_ALLOCATION_TAG,
    'legacy-service-share/' + pin.share,
    ...pin.bindings.map((b) => 'legacy-service-binding/' + b.revisionId + '/' + b.hash),
  ]
}
export function allocatedLegacyCost(cost: CostValue, share: string): CostValue {
  const fraction = Decimal.parse(share)
  if (cost.status === 'calculated') return { ...cost, value: cost.value.times(fraction) }
  if (cost.status === 'unknown' && cost.knownPartial)
    return { ...cost, knownPartial: cost.knownPartial.times(fraction) }
  return cost
}
