import type {
  EnterpriseEvidenceRef,
  EnterpriseMoney,
  EnterprisePeriod,
  EnterpriseQuantity,
  EnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  EnterpriseProvenance,
  EnterpriseRevision,
  EnterpriseRevisionRef,
} from '@/domain/enterprise/revision'

export type EnterpriseScopeDto = EnterpriseScope
export type EnterprisePeriodDto = EnterprisePeriod
export type EnterpriseQuantityDto = EnterpriseQuantity
export type EnterpriseMoneyDto = EnterpriseMoney
export type EnterpriseEvidenceRefDto = EnterpriseEvidenceRef
export type EnterpriseRevisionDto = EnterpriseRevision
export type EnterpriseRevisionRefDto = EnterpriseRevisionRef
export type EnterpriseProvenanceDto = EnterpriseProvenance

/** Money의 Decimal은 JSON 경계에서 문자열로 보존한다. 표시 반올림은 포함하지 않는다. */
export interface EnterpriseCostAmountDto {
  readonly amount: string
  readonly currency: string
}

export type EnterpriseCostValueDto =
  | { readonly status: 'calculated'; readonly value: EnterpriseCostAmountDto }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      readonly knownPartial?: EnterpriseCostAmountDto
    }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }
