import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  ReviseCustomerReviewMaterialsInput,
  EvaluateCustomerReviewMaterialsInput,
} from '@/application/enterprise/use-cases/revise-customer-review-materials'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath } from './enterprise-wire'
export type CustomerMaterialReviseBody = Pick<
  ReviseCustomerReviewMaterialsInput,
  'serviceId' | 'period' | 'expectedRevisionId' | 'expectedGeneration' | 'changes'
>
export type CustomerMaterialEvaluateBody = Pick<
  EvaluateCustomerReviewMaterialsInput,
  'materialRevisionId' | 'expectedGeneration' | 'evaluationKind'
>
export class EnterpriseCustomerMaterialApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private path(scope: EnterpriseScopeDto, reviewId: string) {
    if (scope.dataMode !== 'customer')
      throw new TypeError('고정 고객 자료는 customer 범위가 필요합니다.')
    return `${enterpriseServerPath(scope, 'customer-reviews')}/${enterpriseId(reviewId)}`
  }
  revise(
    scope: EnterpriseScopeDto,
    reviewId: string,
    body: CustomerMaterialReviseBody,
    key: string,
    signal?: AbortSignal,
  ): Promise<CustomerReviewMaterialRevision> {
    const path = this.path(scope, reviewId)
    enterpriseId(key)
    return this.api.request(`${path}/material-revisions`, {
      method: 'POST',
      body,
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    reviewId: string,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<CustomerReviewMaterialRevision> {
    return this.api.request(
      `${this.path(scope, reviewId)}/material-revisions/${enterpriseId(revisionId)}?dataMode=customer`,
      { signal },
    )
  }
  evaluate(
    scope: EnterpriseScopeDto,
    reviewId: string,
    body: CustomerMaterialEvaluateBody,
    key: string,
    signal?: AbortSignal,
  ): Promise<CustomerReviewEvaluationLink> {
    const path = this.path(scope, reviewId)
    enterpriseId(key)
    return this.api.request(`${path}/evaluations`, {
      method: 'POST',
      body,
      idempotencyKey: key,
      signal,
    })
  }
  readEvaluation(
    scope: EnterpriseScopeDto,
    reviewId: string,
    linkId: string,
    signal?: AbortSignal,
  ): Promise<CustomerReviewEvaluationLink> {
    return this.api.request(
      `${this.path(scope, reviewId)}/evaluations/${enterpriseId(linkId)}?dataMode=customer`,
      { signal },
    )
  }
}
