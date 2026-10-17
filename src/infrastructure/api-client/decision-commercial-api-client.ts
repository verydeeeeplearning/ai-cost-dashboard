import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'
import { enterpriseLeafPath } from './enterprise-tca-api-client'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionCommercialPlanView } from '@/application/enterprise/dtos/decision-commercial-plan'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
export class DecisionCommercialApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(
    scope: EnterpriseScopeDto,
    planRevisionId: string,
    input: {
      revenueRevisionId?: string
      recognitionPolicy?: 'service_period' | 'cash_received'
    } = {},
    signal?: AbortSignal,
  ): Promise<DecisionCommercialPlanView> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      recognitionPolicy: input.recognitionPolicy ?? 'service_period',
    })
    if (input.revenueRevisionId)
      query.set('revenueRevisionId', enterpriseId(input.revenueRevisionId))
    return this.api.request(
      `${enterpriseLeafPath(scope, 'views')}/commercial-plans/${enterpriseId(planRevisionId)}?${query}`,
      enterpriseCancellation(signal),
    )
  }
  refresh(
    scope: EnterpriseScopeDto,
    planRevisionId: string,
    input: {
      feedKey: 'standard' | 'refund'
      recognitionPolicy?: 'service_period' | 'cash_received'
      datasetId?: string
      expectedRevisionId: string | null
      expectedGeneration: number
    },
    key: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'views')}/commercial-plans/${enterpriseId(planRevisionId)}/synthetic-revenue`,
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
}
