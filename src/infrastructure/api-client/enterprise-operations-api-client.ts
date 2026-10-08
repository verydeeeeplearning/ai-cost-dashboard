import { enterpriseServerPath } from './enterprise-wire'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  EnterpriseOperations,
  OperatingEditFields,
  OperatingEventInput,
} from '@/application/enterprise/use-cases/enterprise-operations'
import type { OperatingRecordKind } from '@/domain/enterprise/operating-revisions'
import type { EnterpriseWire } from './enterprise-wire'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId as id } from './enterprise-path'
export type OperatingServerView = EnterpriseWire<Awaited<ReturnType<EnterpriseOperations['save']>>>
export type OperatingServerSensitivity = EnterpriseWire<
  Awaited<ReturnType<EnterpriseOperations['sensitivity']>>
>
const segments = {
  operating_model: 'operating-models',
  demand_policy: 'demand-policies',
  redeployment_plan: 'redeployment-plans',
} as const
export class EnterpriseOperationsApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  create(
    scope: EnterpriseScopeDto,
    fields: EnterpriseWire<OperatingEditFields>,
    key: string,
    signal?: AbortSignal,
  ): Promise<OperatingServerView> {
    return this.api.request(enterpriseServerPath(scope, segments[fields.kind]), {
      method: 'POST',
      body: { dataMode: scope.dataMode, fields: this.httpFields(fields) },
      idempotencyKey: key,
      signal,
    })
  }
  revise(
    scope: EnterpriseScopeDto,
    recordId: string,
    fields: EnterpriseWire<Exclude<OperatingEditFields, { kind: 'redeployment_plan' }>>,
    expectedRevisionId: string,
    expectedGeneration: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<OperatingServerView> {
    return this.api.request(
      enterpriseServerPath(scope, `${segments[fields.kind]}/${id(recordId)}/revisions`),
      {
        method: 'POST',
        body: {
          dataMode: scope.dataMode,
          fields: this.httpFields(fields),
          expectedRevisionId: id(expectedRevisionId),
          expectedGeneration,
        },
        idempotencyKey: key,
        signal,
      },
    )
  }
  read(
    scope: EnterpriseScopeDto,
    kind: OperatingRecordKind,
    recordId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<OperatingServerView> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', id(revisionId))
    return this.api.request(
      `${enterpriseServerPath(scope, `${segments[kind]}/${id(recordId)}`)}?${query}`,
      { signal },
    )
  }
  list(
    scope: EnterpriseScopeDto,
    serviceId: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseWire<Awaited<ReturnType<EnterpriseOperations['list']>>>> {
    return this.api.request(
      `${enterpriseServerPath(scope, `services/${id(serviceId)}/operations`)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
  appendEvent(
    scope: EnterpriseScopeDto,
    input: EnterpriseWire<Omit<OperatingEventInput, 'scope'>>,
    key: string,
    signal?: AbortSignal,
  ): Promise<OperatingServerView> {
    const { recordId, ...body } = input
    return this.api.request(
      enterpriseServerPath(scope, `redeployment-plans/${id(recordId)}/events`),
      { method: 'POST', body: { ...body, dataMode: scope.dataMode }, idempotencyKey: key, signal },
    )
  }
  sensitivity(
    scope: EnterpriseScopeDto,
    input: EnterpriseWire<Omit<Parameters<EnterpriseOperations['sensitivity']>[1], 'scope'>>,
    signal?: AbortSignal,
  ): Promise<OperatingServerSensitivity> {
    return this.api.request(enterpriseServerPath(scope, 'operating-models/sensitivity'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      signal,
    })
  }
  private httpFields(fields: EnterpriseWire<OperatingEditFields>) {
    const { kind, ...input } = fields
    void kind
    return input
  }
}

/** 서버 metadata와 nested scope를 제외하고 현재 업무 필드만 새 개정으로 투영한다. */
export function operatingModelDraft(
  view: OperatingServerView,
): EnterpriseWire<Extract<OperatingEditFields, { kind: 'operating_model' }>> {
  const r = view.revision
  if (r.kind !== 'operating_model') throw new Error('운영 공수 개정이 필요합니다.')
  const { scope: modelScope, ...model } = r.model,
    { scope: assistedScope, ...assisted } = r.assisted
  void [modelScope, assistedScope]
  return {
    kind: 'operating_model',
    name: r.name,
    serviceId: r.serviceId,
    serviceRevisionId: r.serviceRevisionId,
    evidenceRefs: r.evidenceRefs,
    model,
    assisted,
    pricing: r.pricing,
    laborDatasetRevisionId: r.laborDatasetRevisionId,
  }
}
