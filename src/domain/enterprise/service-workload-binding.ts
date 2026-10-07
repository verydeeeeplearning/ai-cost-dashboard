import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseQuantity,
  assertEnterpriseUuid,
  assertSameEnterpriseQuantityBasis,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseEvidenceRef,
  type EnterpriseQuantity,
  type EnterpriseScope,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  type EnterpriseRevision,
} from './revision'
import {
  assertEnterpriseText,
  assertBusinessService,
  assertOptionalEnterpriseUuid,
  type BusinessService,
} from './business-service'
import { nonnegativeOperatingDecimal, operatingFraction } from './operating-model'

export interface ExistingProjectWorkload extends EnterpriseScope {
  readonly projectId: string
  readonly projectWorkloadId: string
  readonly scenarioRevisionId: string
  readonly templateWorkloadId: string
  readonly quantity: EnterpriseQuantity
}

export interface ServiceWorkloadAllocation extends EnterpriseScope {
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly quantity: string
  readonly share: string
}

export interface ServiceWorkloadBinding extends BusinessService {
  readonly projectId: string
  readonly projectWorkloadId: string
  readonly scenarioRevisionId: string
}

export function assertServiceWorkloadBinding(binding: ServiceWorkloadBinding): void {
  assertBusinessService(binding)
  for (const field of ['projectId', 'projectWorkloadId', 'scenarioRevisionId'] as const)
    assertEnterpriseUuid(binding[field], field)
}

/** 기존 시나리오 JSON은 참조만 한다. 서비스 관계는 이 독립 불변 개정에서 기록한다. */
export interface ServiceWorkloadBindingRevision extends EnterpriseScope, EnterpriseRevision {
  readonly projectId: string
  readonly projectWorkloadId: string
  readonly scenarioRevisionId: string
  readonly templateWorkloadId: string
  readonly sourceQuantity: EnterpriseQuantity
  readonly splitPolicyRevisionId: string | null
  readonly allocations: readonly ServiceWorkloadAllocation[]
  readonly unallocatedQuantity: string
  readonly unallocatedShare: string
  readonly evidence: readonly EnterpriseEvidenceRef[]
}

export function assertServiceWorkloadBindingRevision(
  binding: ServiceWorkloadBindingRevision,
  source: ExistingProjectWorkload,
): void {
  assertEnterpriseRevision(binding)
  assertSameEnterpriseScope(binding, source)
  for (const field of ['projectId', 'projectWorkloadId', 'scenarioRevisionId'] as const) {
    assertEnterpriseUuid(binding[field], field)
    assertEnterpriseUuid(source[field], field)
    if (binding[field].toLowerCase() !== source[field].toLowerCase())
      throw new InvalidInputError(
        field,
        '매핑은 정확한 프로젝트 업무와 시나리오 개정에 연결해야 한다.',
      )
  }
  assertEnterpriseText(binding.templateWorkloadId, 'templateWorkloadId')
  if (binding.templateWorkloadId !== source.templateWorkloadId)
    throw new InvalidInputError('templateWorkloadId', '개정의 템플릿 대응이 일치하지 않는다.')
  assertEnterpriseQuantity(binding.sourceQuantity)
  assertSameEnterpriseQuantityBasis(binding.sourceQuantity, source.quantity)
  const total = parseEnterpriseDecimal(binding.sourceQuantity.value)
  if (!total.equals(parseEnterpriseDecimal(source.quantity.value)))
    throw new InvalidInputError('sourceQuantity', '원량은 원래 업무의 수량과 같아야 한다.')
  assertOptionalEnterpriseUuid(binding.splitPolicyRevisionId, 'splitPolicyRevisionId')
  if (binding.allocations.length > 1 && binding.splitPolicyRevisionId === null)
    throw new InvalidInputError(
      'splitPolicyRevisionId',
      '여러 서비스 연결에는 명시적 분할 정책 개정이 필요하다.',
    )
  let quantity = nonnegativeOperatingDecimal(binding.unallocatedQuantity, 'unallocatedQuantity')
  let share = operatingFraction(binding.unallocatedShare, 'unallocatedShare')
  if (!total.times(share).equals(quantity))
    throw new InvalidInputError('unallocatedQuantity', '미배분 수량과 미배분 비중이 일치해야 한다.')
  const services = new Set<string>()
  for (const allocation of binding.allocations) {
    assertSameEnterpriseScope(binding, allocation)
    assertEnterpriseRevisionRef({
      entityId: allocation.serviceId,
      revisionId: allocation.serviceRevisionId,
    })
    if (services.has(allocation.serviceId.toLowerCase()))
      throw new InvalidInputError('allocations', '같은 서비스를 중복 연결할 수 없다.')
    services.add(allocation.serviceId.toLowerCase())
    const allocationQuantity = nonnegativeOperatingDecimal(
      allocation.quantity,
      'allocation.quantity',
    )
    const allocationShare = operatingFraction(allocation.share, 'allocation.share')
    if (!total.times(allocationShare).equals(allocationQuantity))
      throw new InvalidInputError('allocations', '분할 수량과 비중이 일치해야 한다.')
    quantity = quantity.plus(allocationQuantity)
    share = share.plus(allocationShare)
  }
  if (!quantity.equals(total) || !share.equals(Decimal.ONE))
    throw new InvalidInputError(
      'allocations',
      '서비스 분할과 미배분은 원량 및 비중 1을 보존해야 한다.',
    )
  if (binding.evidence.length === 0)
    throw new InvalidInputError('evidence', '매핑 근거가 필요하다.')
  binding.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, binding))
}
