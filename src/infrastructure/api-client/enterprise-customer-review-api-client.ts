import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import type { CreateEnterpriseCustomerReviewInput } from '@/application/enterprise/use-cases/create-customer-review'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath } from './enterprise-wire'
export type CustomerReviewCreateBody = Pick<
  CreateEnterpriseCustomerReviewInput,
  'fixtureId' | 'publicReferences'
>
export class EnterpriseCustomerReviewApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private path(scope: EnterpriseScopeDto) {
    if (scope.dataMode !== 'customer')
      throw new TypeError('초기 고객 입력서는 customer 범위로만 저장합니다.')
    return enterpriseServerPath(scope, 'customer-reviews')
  }
  create(
    scope: EnterpriseScopeDto,
    body: CustomerReviewCreateBody,
    key: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseCustomerReview> {
    const path = this.path(scope)
    enterpriseId(key)
    return this.api.request(path, { method: 'POST', body, idempotencyKey: key, signal })
  }
  read(
    scope: EnterpriseScopeDto,
    id: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseCustomerReview> {
    return this.api.request(`${this.path(scope)}/${enterpriseId(id)}?dataMode=customer`, { signal })
  }
}
