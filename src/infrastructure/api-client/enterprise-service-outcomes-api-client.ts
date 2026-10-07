import { enterpriseServerPath } from './enterprise-wire'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  ServiceOutcomeEdit,
  ServiceOutcomeKind,
  ServiceOutcomes,
} from '@/application/enterprise/use-cases/service-outcomes'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId as id } from './enterprise-path'
export type ServiceOutcomeRevision = Awaited<ReturnType<ServiceOutcomes['save']>>
export class EnterpriseServiceOutcomesApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  save(
    scope: EnterpriseScopeDto,
    input: Omit<ServiceOutcomeEdit, 'scope'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<ServiceOutcomeRevision> {
    const { serviceId, ...body } = input
    return this.api.request(enterpriseServerPath(scope, `services/${id(serviceId)}/outcomes`), {
      method: 'POST',
      body: { ...body, dataMode: scope.dataMode },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    serviceId: string,
    revisionId: string,
    kind: ServiceOutcomeKind,
    signal?: AbortSignal,
  ): Promise<ServiceOutcomeRevision> {
    return this.api.request(
      `${enterpriseServerPath(scope, `services/${id(serviceId)}/outcomes/${id(revisionId)}`)}?${new URLSearchParams({ dataMode: scope.dataMode, kind })}`,
      { signal },
    )
  }
}
