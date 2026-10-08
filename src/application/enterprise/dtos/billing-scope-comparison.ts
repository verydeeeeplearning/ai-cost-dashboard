import type {
  compareBillingRecords,
  billingJoinedScope,
  explainBillingVariance,
  BillingScopeRecord,
} from '@/domain/enterprise/billing-scope-comparison'
export interface BillingScopeComparisonDto {
  readonly lineage?: import('../ports/billing-scope-reader').BillingScopeLineage
  readonly dataFingerprint: string
  readonly sourceMode: 'synthetic' | 'customer_input'
  readonly records: readonly BillingScopeRecord[]
  readonly headImportIds: readonly string[]
  readonly costComparison: ReturnType<typeof compareBillingRecords>
  readonly joinedScope: ReturnType<typeof billingJoinedScope>
  readonly variance:
    | ReturnType<typeof explainBillingVariance>
    | { readonly status: 'unknown'; readonly reasonCode: string }
  /** 이 facade는 비용 차이를 편익으로 승격하지 않는다. Economic1 평가가 실현 ROI를 소유한다. */
  readonly realizedRoi: {
    readonly status: 'unknown'
    readonly reasonCode: string
    readonly ratio: null
  }
  readonly saving: null
}
