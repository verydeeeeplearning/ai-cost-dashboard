import type { EnterpriseScope, EnterpriseQuantity, EnterpriseEvidenceRef } from './context'

/** 수요·예약 가정과 측정 dataset의 관측을 같은 receipt에서 혼동하지 않습니다. */
export interface ResourceUsageSource extends EnterpriseScope {
  readonly id: string
  readonly poolRevisionId: string
  readonly serviceRevisionId: string
  readonly serviceId: string
  readonly kind: 'demand' | 'reservation' | 'actual'
  readonly quantity: EnterpriseQuantity
  readonly measurementDatasetRevisionId: string | null
  readonly datumBasis: 'assumed' | 'observed'
  readonly completeness: 'complete' | 'partial'
  readonly syntheticDependency: boolean
  readonly evidence: readonly EnterpriseEvidenceRef[]
}
