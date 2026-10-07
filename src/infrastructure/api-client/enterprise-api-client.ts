import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  BusinessServiceFieldsDto,
  BusinessServiceListDto,
  BusinessServiceViewDto,
} from '@/application/enterprise/dtos/services'
import { PlatformApiClient } from './platform-api-client'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

function base(scope: EnterpriseScopeDto): string {
  return enterprisePath(scope, 'services')
}

/** 조회 범위를 인스턴스에 저장하지 않는다. 모든 요청은 현재 조직·자료 모드를 명시한다. */
export class EnterpriseApiClient {
  constructor(private readonly api: PlatformApiClient) {}

  async listServices(
    scope: EnterpriseScopeDto,
    options: {
      readonly limit?: number
      readonly cursor?: string
      readonly signal?: AbortSignal
    } = {},
  ): Promise<BusinessServiceListDto> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (options.limit !== undefined) query.set('limit', String(options.limit))
    if (options.cursor !== undefined) query.set('cursor', options.cursor)
    return this.api.request(`${base(scope)}?${query}`, cancellation(options.signal))
  }
  async readService(
    scope: EnterpriseScopeDto,
    serviceId: string,
    options: { readonly revisionId?: string; readonly signal?: AbortSignal } = {},
  ): Promise<BusinessServiceViewDto> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (options.revisionId !== undefined) query.set('revisionId', id(options.revisionId))
    return this.api.request(
      `${base(scope)}/${id(serviceId)}?${query}`,
      cancellation(options.signal),
    )
  }
  async createService(
    scope: EnterpriseScopeDto,
    fields: BusinessServiceFieldsDto,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<BusinessServiceViewDto> {
    return this.api.request(base(scope), {
      method: 'POST',
      body: { ...fields, dataMode: scope.dataMode },
      idempotencyKey,
      ...cancellation(signal),
    })
  }
  async reviseService(
    scope: EnterpriseScopeDto,
    serviceId: string,
    input: {
      readonly fields: BusinessServiceFieldsDto
      readonly expectedRevisionId: string
      readonly expectedGeneration: number
    },
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<BusinessServiceViewDto> {
    return this.api.request(`${base(scope)}/${id(serviceId)}/revisions`, {
      method: 'POST',
      body: {
        ...input.fields,
        dataMode: scope.dataMode,
        expectedRevisionId: id(input.expectedRevisionId),
        expectedGeneration: input.expectedGeneration,
      },
      idempotencyKey,
      ...cancellation(signal),
    })
  }
}
