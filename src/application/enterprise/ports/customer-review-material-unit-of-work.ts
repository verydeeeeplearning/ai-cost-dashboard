import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { EnterpriseCustomerReviewReadPorts } from './customer-review-unit-of-work'
import type { EnterpriseCurrentWriteAccessReader } from './current-access-reader'
import type { CustomerReviewMaterialRepository } from './customer-review-material-repository'
import type { CustomerReviewMaterialResolver } from './customer-review-material-resolver'
import type { CustomerReviewEvaluationDispatcher } from './customer-review-evaluation-dispatcher'
export type CustomerReviewMaterialAuditEvent = Omit<NewAuditEvent, 'action'> & {
  readonly action:
    'enterprise.customer_review_materials_revised' | 'enterprise.customer_review_evaluated'
}
export interface CustomerReviewMaterialReadPorts extends EnterpriseCustomerReviewReadPorts {
  readonly reviewMaterials: Pick<
    CustomerReviewMaterialRepository,
    'getHead' | 'getRevision' | 'getEvaluationLink'
  >
  readonly materialResolver: CustomerReviewMaterialResolver
  readonly evaluationDispatcher: Pick<CustomerReviewEvaluationDispatcher, 'readFixed'>
}
export interface CustomerReviewMaterialWritePorts extends Omit<
  CustomerReviewMaterialReadPorts,
  'currentAccess' | 'reviewMaterials' | 'evaluationDispatcher'
> {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly reviewMaterials: CustomerReviewMaterialRepository
  readonly evaluationDispatcher: CustomerReviewEvaluationDispatcher
  readonly materialAudit: { append(event: CustomerReviewMaterialAuditEvent): Promise<void> }
}
export interface CustomerReviewMaterialUnitOfWork {
  run<T>(work: (tx: CustomerReviewMaterialWritePorts) => Promise<T>): Promise<T>
  readSnapshot<T>(work: (tx: CustomerReviewMaterialReadPorts) => Promise<T>): Promise<T>
}
