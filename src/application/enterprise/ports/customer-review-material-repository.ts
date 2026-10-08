import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewMaterialHead,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
export interface CustomerReviewMaterialCommand extends EnterpriseScope {
  readonly actorUserId: string
  readonly logicalCommandId: string
  readonly reviewId: string
  readonly requestHash: string
  readonly kind: 'revision' | 'evaluation'
  readonly resultId: string
}
export interface CustomerReviewMaterialRepository {
  lockCommand(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string): Promise<void>
  lockHead(scope: EnterpriseScope, reviewId: string): Promise<void>
  findCommand(
    scope: EnterpriseScope,
    actorUserId: string,
    logicalCommandId: string,
  ): Promise<CustomerReviewMaterialCommand | null>
  insertCommand(command: CustomerReviewMaterialCommand): Promise<void>
  getHead(scope: EnterpriseScope, reviewId: string): Promise<CustomerReviewMaterialHead>
  getRevision(scope: EnterpriseScope, id: string): Promise<CustomerReviewMaterialRevision | null>
  insertRevision(revision: CustomerReviewMaterialRevision): Promise<void>
  compareAndSwapHead(
    scope: EnterpriseScope,
    reviewId: string,
    expected: CustomerReviewMaterialHead,
    next: CustomerReviewMaterialHead,
  ): Promise<boolean>
  getEvaluationLink(
    scope: EnterpriseScope,
    id: string,
  ): Promise<CustomerReviewEvaluationLink | null>
  insertEvaluationLink(link: CustomerReviewEvaluationLink): Promise<void>
}
