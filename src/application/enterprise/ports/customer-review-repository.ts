import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
export interface EnterpriseCustomerReviewCreation {
  readonly organizationId: string
  readonly dataMode: 'customer'
  readonly actorUserId: string
  readonly logicalCommandId: string
  readonly requestHash: string
  readonly review: EnterpriseCustomerReview
}
/** 새 고객 입력서만 저장한다. 데모 원문·관측·역할·권한 repository를 읽거나 복제하지 않는다. */
export interface EnterpriseCustomerReviewRepository {
  /** (organizationId,customer,actorUserId,logicalCommandId)를 같은 transaction에서 잠근다. */
  lockCommand(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string): Promise<void>
  findCreation(
    scope: EnterpriseScope,
    actorUserId: string,
    logicalCommandId: string,
  ): Promise<EnterpriseCustomerReviewCreation | null>
  /** review·개정·command uniqueness를 저장한다. 실패하면 감사와 함께 rollback한다. */
  insertCreation(creation: EnterpriseCustomerReviewCreation): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<EnterpriseCustomerReview | null>
}
