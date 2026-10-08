import type { Actor } from '@/domain/platform/access/authorize'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CustomerReviewPublicReference } from '@/domain/enterprise/customer-review'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentWriteAccessReader,
} from './current-access-reader'
import type { EnterpriseCustomerReviewRepository } from './customer-review-repository'

/** 실제 고정 공개 자료의 존재·열람/참조 가능 상태만 검사한다. 값을 반환하거나 이용권을 부여하지 않는다. */
export interface EnterpriseCustomerReviewPublicReferenceAccess {
  requireLinkAccess(request: {
    readonly actor: Actor
    readonly scope: EnterpriseScope
    readonly reference: CustomerReviewPublicReference
    readonly now: Date
    readonly purpose: 'manual_reference_only'
  }): Promise<void>
}
export type EnterpriseCustomerReviewAuditEvent = Omit<NewAuditEvent, 'action'> & {
  readonly action: 'enterprise.customer_review_created'
}
export interface EnterpriseCustomerReviewReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly customerReviews: Pick<EnterpriseCustomerReviewRepository, 'getById'>
  readonly publicReferences: EnterpriseCustomerReviewPublicReferenceAccess
}
export interface EnterpriseCustomerReviewWritePorts extends Omit<
  EnterpriseCustomerReviewReadPorts,
  'currentAccess' | 'customerReviews'
> {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly customerReviews: EnterpriseCustomerReviewRepository
  readonly customerReviewAudit: { append(event: EnterpriseCustomerReviewAuditEvent): Promise<void> }
}
/** 기존 enterprise tx에 포트를 결합한다. 독립 중첩 transaction은 열지 않는다. */
export interface EnterpriseCustomerReviewUnitOfWork {
  run<T>(work: (tx: EnterpriseCustomerReviewWritePorts) => Promise<T>): Promise<T>
  readSnapshot<T>(work: (tx: EnterpriseCustomerReviewReadPorts) => Promise<T>): Promise<T>
}
