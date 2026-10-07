import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type { Observations } from '@/application/enterprise/use-cases/observations'
import type { ObservationKind } from '@/domain/enterprise/observation-record'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId as id } from './enterprise-path'
import { enterpriseServerPath } from './enterprise-wire'
export class EnterpriseObservationRecordApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  revise(
    scope: EnterpriseScopeDto,
    input: Omit<Parameters<Observations['revise']>[1], 'scope'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    return this.api.request(enterpriseServerPath(scope, 'observations'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    kind: ObservationKind,
    entityId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', id(revisionId))
    return this.api.request(
      `${enterpriseServerPath(scope, `observations/${kind}/${id(entityId)}`)}?${query}`,
      { signal },
    )
  }
  commercialPreview(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<Observations['commercialPreview']>>> {
    return this.api.request(
      `${enterpriseServerPath(scope, `commercial-plans/${id(revisionId)}/preview`)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
}
