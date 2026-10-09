import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseScope,
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import {
  assertEnterpriseRevision,
  assertEnterpriseProvenance,
  type EnterpriseRevision,
  type EnterpriseProvenance,
} from '@/domain/enterprise/revision'
import {
  assertEvidenceContext,
  type EnterpriseEvidenceContext,
} from '@/domain/enterprise/evidence-source'

export interface ProviderOfferingFields {
  readonly providerKey: string
  readonly providerName: string
  readonly region: string
  readonly sku: string
  readonly gpuModel: string
  readonly supportScope: 'included' | 'excluded' | 'unknown'
  readonly supportDetails: string | null
  readonly provenance: EnterpriseProvenance
}
export interface ProviderOffering extends EnterpriseScope {
  readonly id: string
  readonly currentRevisionId: string
  readonly generation: number
  readonly createdAt: string
  readonly createdBy: string
}
export interface ProviderOfferingRevision
  extends EnterpriseRevision, EnterpriseScope, ProviderOfferingFields {}
export interface ProviderEvidenceLink {
  readonly context: EnterpriseEvidenceContext
  readonly evidenceRevisionId: string
  readonly applicabilityRevisionId: string
}
export type ProviderEvidenceRole = 'price' | 'public_assessment' | 'technical_measurement'
export interface ProviderEvidenceBindingManifest extends ProviderEvidenceLink {
  readonly role: ProviderEvidenceRole
  readonly source: { readonly id: string; readonly hash: string }
  readonly capture: {
    readonly id: string
    readonly hash: string
    readonly mode: 'stored' | 'link_only'
    readonly rawBytesHash: string | null
  }
  readonly captureRights: { readonly id: string; readonly hash: string }
  readonly processingRights: { readonly id: string; readonly hash: string }
  readonly evidence: { readonly id: string; readonly hash: string }
  readonly applicability: { readonly id: string; readonly hash: string }
  readonly syntheticDependency: boolean
}
export interface ProviderPriceFields {
  readonly priceBasis: 'public_reference' | 'reviewed_quote' | 'hypothesis'
  readonly catalogId: string | null
  readonly unitPrice: { readonly amount: string; readonly currency: string; readonly unit: string }
  readonly period: EnterprisePeriod
  readonly evidence: ProviderEvidenceLink
}
export interface ProviderPriceRevision
  extends EnterpriseRevision, EnterpriseScope, ProviderPriceFields {
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly binding: ProviderEvidenceBindingManifest
}
export interface ProviderOfferingApprovalTarget {
  readonly type: 'provider_offering'
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly priceRevisionId: string
  readonly frozenInputId: string
  readonly frozenInputHash: string
}
export interface ProviderFrozenInput extends EnterpriseRevision, EnterpriseScope {
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly purpose: 'calculation_input' | 'approval_input'
  readonly quantity: string
  readonly unit: string
  readonly priceSubtotal: { readonly amount: string; readonly currency: string }
  readonly inputManifest: {
    readonly offering: { readonly id: string; readonly hash: string }
    readonly price: { readonly id: string; readonly hash: string }
    readonly publicAssessment: { readonly id: string; readonly hash: string } | null
    readonly technicalMeasurement: { readonly id: string; readonly hash: string } | null
    readonly evidenceBindings: readonly ProviderEvidenceBindingManifest[]
  }
  readonly inputManifestHash: string
  readonly syntheticDependency: boolean
}
export function providerText(value: string, field: string): void {
  if (typeof value !== 'string' || !value.trim() || value.length > 1000)
    throw new InvalidInputError(field, '값이 있는 1000자 이하 문자열이 필요합니다.')
}
export function providerNumber(value: string, field: string): Decimal {
  if (typeof value !== 'string' || value.length > MAX_DECIMAL_TEXT_LENGTH)
    throw new InvalidInputError(field, '길이 제한이 있는 Decimal 문자열이 필요합니다.')
  const result = Decimal.parse(value)
  if (result.isNegative()) throw new InvalidInputError(field, '음수를 사용할 수 없습니다.')
  return result
}
export function providerPriceSubtotal(unitPrice: string, quantity: string): string {
  return providerNumber(unitPrice, 'unitPrice')
    .times(providerNumber(quantity, 'quantity'))
    .toString()
}
export function assertProviderOfferingFields(fields: ProviderOfferingFields): void {
  for (const name of ['providerKey', 'providerName', 'region', 'sku', 'gpuModel'] as const)
    providerText(fields[name], name)
  if (!['included', 'excluded', 'unknown'].includes(fields.supportScope))
    throw new InvalidInputError('supportScope', '지원 범위가 필요합니다.')
  if (fields.supportDetails !== null) providerText(fields.supportDetails, 'supportDetails')
  assertEnterpriseProvenance(fields.provenance)
}
export function assertProviderEvidenceLink(link: ProviderEvidenceLink): void {
  assertEvidenceContext(link.context)
  assertEnterpriseUuid(link.evidenceRevisionId, 'evidenceRevisionId')
  assertEnterpriseUuid(link.applicabilityRevisionId, 'applicabilityRevisionId')
}
export function assertProviderPriceFields(fields: ProviderPriceFields): void {
  if (!['public_reference', 'reviewed_quote', 'hypothesis'].includes(fields.priceBasis))
    throw new InvalidInputError('priceBasis', '가격의 확인 수준이 필요합니다.')
  if (fields.catalogId !== null) providerText(fields.catalogId, 'catalogId')
  providerNumber(fields.unitPrice.amount, 'unitPrice.amount')
  if (!/^[A-Z]{3}$/.test(fields.unitPrice.currency))
    throw new InvalidInputError('currency', '대문자 통화 코드가 필요합니다.')
  providerText(fields.unitPrice.unit, 'unit')
  assertEnterprisePeriod(fields.period)
  assertProviderEvidenceLink(fields.evidence)
}
export function assertProviderBinding(binding: ProviderEvidenceBindingManifest): void {
  assertProviderEvidenceLink(binding)
  if (typeof binding.syntheticDependency !== 'boolean')
    throw new InvalidInputError('syntheticDependency', 'A boolean provenance flag is required.')
  if (!['price', 'public_assessment', 'technical_measurement'].includes(binding.role))
    throw new InvalidInputError('role', '근거 용도가 필요합니다.')
  for (const key of [
    'source',
    'capture',
    'captureRights',
    'processingRights',
    'evidence',
    'applicability',
  ] as const) {
    assertEnterpriseUuid(binding[key].id, key)
    if (!/^[a-f0-9]{64}$/.test(binding[key].hash))
      throw new InvalidInputError(key, '고정 hash가 필요합니다.')
  }
  if (
    binding.evidence.id !== binding.evidenceRevisionId ||
    binding.applicability.id !== binding.applicabilityRevisionId
  )
    throw new InvalidInputError('binding', '참조와 고정 사슬이 같아야 합니다.')
  if (
    !['stored', 'link_only'].includes(binding.capture.mode) ||
    (binding.capture.mode === 'stored'
      ? !/^[a-f0-9]{64}$/.test(binding.capture.rawBytesHash ?? '')
      : binding.capture.rawBytesHash !== null)
  )
    throw new InvalidInputError('capture', '원문 저장 상태와 hash가 같아야 합니다.')
}
export function assertProviderOfferingRevision(value: ProviderOfferingRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertProviderOfferingFields(value)
}
export function assertProviderPriceRevision(value: ProviderPriceRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertProviderPriceFields(value)
  assertProviderBinding(value.binding)
  assertEnterpriseUuid(value.offeringId)
  assertEnterpriseUuid(value.offeringRevisionId)
  if (
    value.binding.role !== 'price' ||
    value.binding.evidenceRevisionId !== value.evidence.evidenceRevisionId ||
    value.binding.applicabilityRevisionId !== value.evidence.applicabilityRevisionId
  )
    throw new InvalidInputError('binding', '가격 근거가 정확히 일치해야 합니다.')
}
export function assertProviderFrozenInput(value: ProviderFrozenInput): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertEnterpriseUuid(value.offeringId)
  assertEnterpriseUuid(value.offeringRevisionId)
  if (!['calculation_input', 'approval_input'].includes(value.purpose))
    throw new InvalidInputError('purpose', '고정 입력 용도가 필요합니다.')
  providerNumber(value.quantity, 'quantity')
  providerNumber(value.priceSubtotal.amount, 'priceSubtotal')
  providerText(value.unit, 'unit')
  if (
    !/^[A-Z]{3}$/.test(value.priceSubtotal.currency) ||
    !/^[a-f0-9]{64}$/.test(value.inputManifestHash)
  )
    throw new InvalidInputError('manifest', '통화·manifest hash가 필요합니다.')
  for (const ref of [
    value.inputManifest.offering,
    value.inputManifest.price,
    value.inputManifest.publicAssessment,
    value.inputManifest.technicalMeasurement,
  ]) {
    if (ref) {
      assertEnterpriseUuid(ref.id)
      if (!/^[a-f0-9]{64}$/.test(ref.hash))
        throw new InvalidInputError('hash', '개정 hash가 필요합니다.')
    }
  }
  if (
    value.inputManifest.offering.id !== value.offeringRevisionId ||
    value.inputManifest.evidenceBindings.filter((b) => b.role === 'price').length !== 1 ||
    value.inputManifest.evidenceBindings.length > 3 ||
    ['public_assessment', 'technical_measurement'].some(
      (role) =>
        value.inputManifest.evidenceBindings.filter((b) => b.role === role).length > 1 ||
        (value.inputManifest.evidenceBindings.some((b) => b.role === role) &&
          (role === 'public_assessment'
            ? value.inputManifest.publicAssessment
            : value.inputManifest.technicalMeasurement) === null),
    )
  )
    throw new InvalidInputError('manifest', '고정 개정과 근거 용도가 정확히 일치해야 합니다.')
  value.inputManifest.evidenceBindings.forEach(assertProviderBinding)
  if (
    typeof value.syntheticDependency !== 'boolean' ||
    (!value.syntheticDependency &&
      value.inputManifest.evidenceBindings.some((b) => b.syntheticDependency))
  )
    throw new InvalidInputError('syntheticDependency', 'Synthetic evidence must remain visible.')
}
