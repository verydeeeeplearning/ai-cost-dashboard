import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type { UiWire } from '@/application/enterprise/dtos/ui-editing'
import type { Observations } from '@/application/enterprise/use-cases/observations'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'
import { enterpriseLeafPath } from './enterprise-tca-api-client'
export type RevenueImportDraft = UiWire<
  Omit<Parameters<Observations['previewRevenue']>[1], 'scope'>
>
export type RevenueImportView = UiWire<Awaited<ReturnType<Observations['readRevenueImport']>>>
export type RevenueConfirmInput = Omit<
  Parameters<Observations['confirmRevenue']>[1],
  'scope' | 'importId'
>
export type RevenueCommercialPreview = UiWire<
  Awaited<ReturnType<Observations['commercialPreview']>>
>
export class EnterpriseRevenueApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  preview(
    scope: EnterpriseScopeDto,
    input: RevenueImportDraft,
    key: string,
    signal?: AbortSignal,
  ): Promise<RevenueImportView | null> {
    return this.api.request(enterpriseLeafPath(scope, 'revenue-imports'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
  readImport(
    scope: EnterpriseScopeDto,
    id: string,
    signal?: AbortSignal,
  ): Promise<RevenueImportView> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'revenue-imports')}/${enterpriseId(id)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
  validate(
    scope: EnterpriseScopeDto,
    id: string,
    generation: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<RevenueImportView | null> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'revenue-imports')}/${enterpriseId(id)}/validate`,
      {
        method: 'POST',
        body: { dataMode: scope.dataMode, expectedGeneration: generation },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  confirm(
    scope: EnterpriseScopeDto,
    id: string,
    input: RevenueConfirmInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'revenue-imports')}/${enterpriseId(id)}/confirm`,
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  reject(
    scope: EnterpriseScopeDto,
    id: string,
    generation: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<Observations['rejectRevenue']>>> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'revenue-imports')}/${enterpriseId(id)}/reject`,
      {
        method: 'POST',
        body: { dataMode: scope.dataMode, expectedGeneration: generation },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  readDataset(
    scope: EnterpriseScopeDto,
    entityId: string,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'observations')}/revenue_dataset/${enterpriseId(entityId)}?dataMode=${scope.dataMode}&revisionId=${enterpriseId(revisionId)}`,
      enterpriseCancellation(signal),
    )
  }
  commercial(
    scope: EnterpriseScopeDto,
    planId: string,
    datasetId: string,
    basis: 'service_period' | 'cash_received',
    signal?: AbortSignal,
  ): Promise<RevenueCommercialPreview> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'commercial-plans')}/${enterpriseId(planId)}/preview?dataMode=${scope.dataMode}&revenueRevisionId=${enterpriseId(datasetId)}&recognitionPolicy=${basis}`,
      enterpriseCancellation(signal),
    )
  }
}
