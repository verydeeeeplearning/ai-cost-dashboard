import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterpriseQuantity,
  assertSameEnterpriseQuantityBasis,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { assertEnterpriseText } from './business-service'
import {
  assertServiceWorkloadBindingRevision,
  type ExistingProjectWorkload,
  type ServiceWorkloadBinding,
  type ServiceWorkloadBindingRevision,
} from './service-workload-binding'
export interface WorkloadRegistration extends ExistingProjectWorkload, EnterpriseRevision {
  readonly scenarioId: string
  readonly scenarioHeadRevisionId: string
  readonly sourceInputHash: string
  readonly quantityBasis: 'declared_assumption'
  readonly assumptionReason: string
  readonly syntheticDependency: true
}
export type WorkloadSplitPolicy = ServiceWorkloadBinding
export interface WorkloadSplitPolicyRevision extends ServiceWorkloadBindingRevision {
  readonly kind: 'workload_split_policy'
  readonly reason: string
  readonly splitPolicyRevisionId: null
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export function assertWorkloadRegistration(r: WorkloadRegistration): void {
  assertEnterpriseScope(r)
  assertEnterpriseRevision(r)
  assertEnterpriseQuantity(r.quantity)
  for (const k of [
    'projectId',
    'projectWorkloadId',
    'scenarioRevisionId',
    'scenarioId',
    'scenarioHeadRevisionId',
  ] as const)
    assertEnterpriseUuid(r[k], k)
  assertEnterpriseText(r.templateWorkloadId, 'templateWorkloadId')
  assertEnterpriseText(r.assumptionReason, 'assumptionReason', 2000)
  if (
    !same(r.entityId, r.projectWorkloadId) ||
    r.revisionNo !== 1 ||
    r.parentRevisionId !== null ||
    r.schemaVersion !== 1 ||
    !/^[a-f0-9]{64}$/.test(r.sourceInputHash) ||
    r.quantityBasis !== 'declared_assumption' ||
    r.syntheticDependency !== true
  )
    throw new InvalidInputError(
      'registration',
      '등록 수량은 고정 원천을 명시한 가정이며 실제 관측으로 승격하지 않습니다.',
    )
}
export function assertWorkloadSplitPolicy(
  p: WorkloadSplitPolicyRevision,
  source: ExistingProjectWorkload,
): void {
  assertEnterpriseText(p.reason, 'reason', 2000)
  if (
    p.kind !== 'workload_split_policy' ||
    p.splitPolicyRevisionId !== null ||
    p.schemaVersion !== 1
  )
    throw new InvalidInputError('splitPolicy', '고정 typed 분할 정책 개정이 필요합니다.')
  // 보존식은 기존 binding과 같은 함수로 확인한다. 정책 자체를 명시적 분할 참조로 사용한다.
  assertServiceWorkloadBindingRevision({ ...p, splitPolicyRevisionId: p.id }, source)
}
export function assertWorkloadSplitMatches(
  p: WorkloadSplitPolicyRevision,
  b: ServiceWorkloadBindingRevision,
  s: ExistingProjectWorkload,
): void {
  assertWorkloadSplitPolicy(p, s)
  assertServiceWorkloadBindingRevision(b, s)
  assertSameEnterpriseScope(p, b)
  assertSameEnterpriseQuantityBasis(p.sourceQuantity, b.sourceQuantity)
  if (
    b.splitPolicyRevisionId === null ||
    !same(p.id, b.splitPolicyRevisionId) ||
    !same(p.projectId, b.projectId) ||
    !same(p.projectWorkloadId, b.projectWorkloadId) ||
    !same(p.scenarioRevisionId, b.scenarioRevisionId) ||
    p.templateWorkloadId !== b.templateWorkloadId ||
    p.allocations.length !== b.allocations.length ||
    !Decimal.parse(p.unallocatedQuantity).equals(Decimal.parse(b.unallocatedQuantity)) ||
    !Decimal.parse(p.unallocatedShare).equals(Decimal.parse(b.unallocatedShare))
  )
    throw new InvalidInputError('splitPolicy', '원천·고정 분할 정책·미배분이 일치해야 합니다.')
  for (const a of b.allocations) {
    const expected = p.allocations.find((x) => same(x.serviceId, a.serviceId))
    if (
      !expected ||
      !same(expected.serviceRevisionId, a.serviceRevisionId) ||
      !Decimal.parse(expected.quantity).equals(Decimal.parse(a.quantity)) ||
      !Decimal.parse(expected.share).equals(Decimal.parse(a.share))
    )
      throw new InvalidInputError(
        'allocations',
        '서비스·고정 개정·수량·비중은 고정 정책과 같아야 합니다.',
      )
  }
}
export interface WorkloadScenarioSource extends EnterpriseScope {
  readonly projectId: string
  readonly scenarioId: string
  readonly scenarioRevisionId: string
  readonly scenarioHeadRevisionId: string | null
  readonly scenarioGeneration: number
  readonly inputHash: string
  readonly projectStatus: 'active' | 'archived'
  readonly scenarioStatus: 'active' | 'archived'
  readonly templateWorkloadIds: readonly string[]
  readonly registeredWorkloads: readonly {
    readonly projectWorkloadId: string
    readonly templateWorkloadId: string
  }[]
}
