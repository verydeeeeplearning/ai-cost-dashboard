import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionPortfolioView } from '@/application/enterprise/dtos/decision-portfolio'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'

export interface PortfolioEvaluationSelection {
  readonly id: string
  readonly fingerprint: string
}

export class DecisionPortfolioApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    selection?: PortfolioEvaluationSelection,
    comparison?: PortfolioEvaluationSelection,
    signal?: AbortSignal,
    cursor?: string,
  ): Promise<DecisionPortfolioView> {
    if (!['demo', 'customer'].includes(scope.dataMode))
      throw new TypeError('자료 모드를 선택해야 합니다.')
    if (comparison && !selection) throw new TypeError('비교할 주 평가를 선택해야 합니다.')
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (cursor) query.set('cursor', cursor)
    if (selection) {
      query.set('evaluationId', enterpriseId(selection.id))
      query.set('fingerprint', selection.fingerprint)
    }
    if (comparison) {
      query.set('comparisonEvaluationId', enterpriseId(comparison.id))
      query.set('comparisonFingerprint', comparison.fingerprint)
    }
    return this.api.request(
      `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/views/portfolios/${enterpriseId(portfolioId)}?${query}`,
      enterpriseCancellation(signal),
    )
  }
}
