import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  ProviderOffering,
  ProviderOfferingRevision,
  ProviderOfferingFields,
  ProviderPriceFields,
  ProviderFrozenInput,
  ProviderOfferingApprovalTarget,
  ProviderPriceRevision,
} from '@/domain/providers/provider-offering'
import type {
  ProviderApplicationFields,
  ProviderApplicationRevision,
} from '@/domain/providers/provider-evidence-applicability'
export interface ProviderOfferingView {
  readonly offering: ProviderOffering
  readonly revision: ProviderOfferingRevision
  readonly publicAssessment: ProviderApplicationRevision | null
  readonly technicalMeasurement: ProviderApplicationRevision | null
  readonly rating: {
    readonly status: 'unknown' | 'assessed'
    readonly score: string | null
    readonly grade: string | null
    readonly rank: null
  }
}
export type ProviderOfferingRecord = Pick<ProviderOfferingView, 'offering' | 'revision'>
export interface ProviderOfferingPriceHistory {
  readonly offering: {
    readonly entityId: string
    readonly revisionId: string
    readonly hash: string
  }
  readonly prices: readonly ProviderPriceRevision[]
}
export interface ProviderOfferingCreate {
  readonly scope: EnterpriseScope
  readonly fields: ProviderOfferingFields
  readonly logicalCommandId: string
}
export interface ProviderOfferingRevise extends ProviderOfferingCreate {
  readonly offeringId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
}
export interface ProviderPriceRecord {
  readonly scope: EnterpriseScope
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly previousPriceRevisionId: string | null
  readonly fields: ProviderPriceFields
  readonly logicalCommandId: string
}
export interface ProviderApplicationRecord {
  readonly scope: EnterpriseScope
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
  readonly fields: ProviderApplicationFields
  readonly logicalCommandId: string
}
export interface ProviderFreezeInput {
  readonly scope: EnterpriseScope
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly priceRevisionId: string
  readonly publicAssessmentRevisionId: string | null
  readonly technicalMeasurementRevisionId: string | null
  readonly quantity: string
  readonly purpose: ProviderFrozenInput['purpose']
  readonly logicalCommandId: string
}
export interface ProviderFrozenInputView {
  readonly input: ProviderFrozenInput
  readonly approvalTarget: ProviderOfferingApprovalTarget
}
