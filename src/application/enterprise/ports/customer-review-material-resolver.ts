import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type {
  CustomerReviewMaterialReference,
  ResolvedCustomerReviewMaterial,
} from '@/domain/enterprise/customer-review-materials'
export interface CustomerReviewMaterialTarget extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
}
/** 실제 typed reader의 strict hash·범위·의미 검증 결과다. 클라이언트의 제공 필드/권리를 신뢰하지 않는다. */
export interface CustomerReviewMaterialResolver {
  requireService(context: RequestContext, target: CustomerReviewMaterialTarget): Promise<void>
  resolve(
    context: RequestContext,
    target: CustomerReviewMaterialTarget,
    reference: CustomerReviewMaterialReference,
  ): Promise<ResolvedCustomerReviewMaterial>
  /** read는 고정 입력과 현재 read만, process는 현재 read/process/internal_report·source state를 검사한다. */
  requireCurrentUse(
    context: RequestContext,
    target: CustomerReviewMaterialTarget,
    material: ResolvedCustomerReviewMaterial,
    purpose: 'read' | 'process',
  ): Promise<void>
}
