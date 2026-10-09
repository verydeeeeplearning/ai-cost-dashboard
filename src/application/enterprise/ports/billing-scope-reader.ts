import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentAccessRequest,
} from './current-access-reader'
import type { EnterpriseDataReference } from '../access'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { ActualCostKind } from '@/domain/platform/billing/actual-record'
import type {
  BillingScopePlan,
  BillingScopeRecord,
  BillingScopeMapping,
  BillingOutcomeScope,
  BillingScopeValue,
  BillingCounterfactual,
} from '@/domain/enterprise/billing-scope-comparison'

export interface BillingScopeSelection extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly provider: string
  readonly externalAccountId: string
  readonly costKind: ActualCostKind
  readonly mappingRevisionId: string
  readonly join: 'cost_only' | 'cost_outcome_value'
}
export interface BillingScopeLineage {
  readonly counterfactual?: import('@/domain/enterprise/billing-counterfactual').BillingCounterfactualBinding
  readonly mapping: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
  readonly service: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
  readonly ledger: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
  readonly boundary: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
  readonly definition: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
  readonly costLines: readonly import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference[]
  readonly sources: readonly {
    readonly admission: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly importId: string
    readonly rawBytesHash: string
    readonly source: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly capture: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly rights: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly evidence: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly applicability: import('@/domain/enterprise/billing-scope-mapping').BillingFixedReference
    readonly parser: import('@/domain/enterprise/billing-scope-mapping').BillingDemoAdmission['parser']
  }[]
}
export interface BillingScopeProjection {
  readonly lineage?: BillingScopeLineage
  readonly syntheticDependency: boolean
  /** 소비 adapter는 고정 기준선의 참조·hash·이용권과 조직/mode/service를 검증한 뒤 반환한다. */
  readonly plan: BillingScopePlan
  readonly outcome: BillingOutcomeScope | null
  readonly values: readonly BillingScopeValue[]
  readonly counterfactual: BillingCounterfactual | null
}
export interface BillingScopeSnapshot extends BillingScopeProjection {
  readonly records: readonly BillingScopeRecord[]
  readonly coverageComplete: boolean
  readonly headImportIds: readonly string[]
}
/** 서비스 매핑과 원래 청구 열은 서로 다른 계약이다. 동일 DB transaction에 결합해 사용한다. */
export interface BillingScopeProjectionReader {
  requiredReadReferences(selection: BillingScopeSelection): readonly EnterpriseDataReference[]
  readProjection(
    selection: BillingScopeSelection,
    context?: import('@/application/platform/request-context').RequestContext,
  ): Promise<BillingScopeProjection | null>
  mapRecord(
    selection: BillingScopeSelection,
    record: BillingScopeRecord,
  ): Promise<BillingScopeMapping | null>
}
export interface BillingScopeReader {
  requiredReadReferences(selection: BillingScopeSelection): readonly EnterpriseDataReference[]
  read(
    selection: BillingScopeSelection,
    context?: import('@/application/platform/request-context').RequestContext,
  ): Promise<BillingScopeSnapshot | null>
}
export interface BillingScopeReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly billingScope: BillingScopeReader
}
export interface BillingScopeReadUnitOfWork {
  /** 읽기 전용 REPEATABLE READ; baseline/mapping/head/원열을 같은 transaction에서 읽는다. */
  readSnapshot<T>(work: (ports: BillingScopeReadPorts) => Promise<T>): Promise<T>
  /** 데이터 snapshot 밖의 새 조회에서 현재 권한과 선택한 고정 입력의 이용권을 다시 확인한다. */
  revalidateReadAccess(
    request: EnterpriseCurrentAccessRequest,
    selection: BillingScopeSelection,
  ): Promise<void>
}
