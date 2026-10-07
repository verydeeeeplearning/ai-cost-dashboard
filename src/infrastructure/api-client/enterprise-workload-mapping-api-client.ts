import { enterpriseServerPath } from './enterprise-wire'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  WorkloadRegistrationFields,
  WorkloadRegistrationView,
  WorkloadBindingFields,
  WorkloadBindingView,
  WorkloadSplitFields,
  WorkloadSplitView,
} from '@/application/enterprise/dtos/workload-mapping'
import type { WorkloadMappings } from '@/application/enterprise/use-cases/workload-mappings'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId as id } from './enterprise-path'
export type WorkloadServerSource = Awaited<ReturnType<WorkloadMappings['scenarioSource']>>
export class EnterpriseWorkloadMappingApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  register(
    scope: EnterpriseScopeDto,
    fields: WorkloadRegistrationFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<WorkloadRegistrationView> {
    return this.api.request(enterpriseServerPath(scope, 'project-workloads'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, fields },
      idempotencyKey: key,
      signal,
    })
  }
  registration(
    scope: EnterpriseScopeDto,
    workloadId: string,
    scenarioRevisionId: string,
    signal?: AbortSignal,
  ): Promise<WorkloadRegistrationView> {
    return this.api.request(
      `${enterpriseServerPath(scope, `project-workloads/${id(workloadId)}`)}?${new URLSearchParams({ dataMode: scope.dataMode, scenarioRevisionId: id(scenarioRevisionId) })}`,
      { signal },
    )
  }
  source(
    scope: EnterpriseScopeDto,
    projectId: string,
    scenarioRevisionId: string,
    signal?: AbortSignal,
  ): Promise<WorkloadServerSource> {
    return this.api.request(
      `${enterpriseServerPath(scope, `projects/${id(projectId)}/scenario-revisions/${id(scenarioRevisionId)}/workload-source`)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
  list(
    scope: EnterpriseScopeDto,
    workloadId: string,
    scenarioRevisionId: string,
    signal?: AbortSignal,
  ): Promise<readonly WorkloadBindingView[]> {
    return this.api.request(
      `${enterpriseServerPath(scope, `project-workloads/${id(workloadId)}/workload-bindings`)}?${new URLSearchParams({ dataMode: scope.dataMode, scenarioRevisionId: id(scenarioRevisionId) })}`,
      { signal },
    )
  }
  createBinding(
    scope: EnterpriseScopeDto,
    fields: WorkloadBindingFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<WorkloadBindingView> {
    return this.save(scope, 'workload-bindings', fields, key, undefined, signal)
  }
  reviseBinding(
    scope: EnterpriseScopeDto,
    recordId: string,
    fields: WorkloadBindingFields,
    expectedRevisionId: string,
    expectedGeneration: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<WorkloadBindingView> {
    return this.save(
      scope,
      'workload-bindings',
      fields,
      key,
      { recordId, expectedRevisionId, expectedGeneration },
      signal,
    )
  }
  readBinding(
    scope: EnterpriseScopeDto,
    recordId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<WorkloadBindingView> {
    return this.read(scope, 'workload-bindings', recordId, revisionId, signal)
  }
  createSplit(
    scope: EnterpriseScopeDto,
    fields: WorkloadSplitFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<WorkloadSplitView> {
    return this.save(scope, 'workload-split-policies', fields, key, undefined, signal)
  }
  reviseSplit(
    scope: EnterpriseScopeDto,
    recordId: string,
    fields: WorkloadSplitFields,
    expectedRevisionId: string,
    expectedGeneration: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<WorkloadSplitView> {
    return this.save(
      scope,
      'workload-split-policies',
      fields,
      key,
      { recordId, expectedRevisionId, expectedGeneration },
      signal,
    )
  }
  readSplit(
    scope: EnterpriseScopeDto,
    recordId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<WorkloadSplitView> {
    return this.read(scope, 'workload-split-policies', recordId, revisionId, signal)
  }
  private save<T>(
    scope: EnterpriseScopeDto,
    segment: string,
    fields: WorkloadBindingFields | WorkloadSplitFields,
    key: string,
    cas?: { recordId: string; expectedRevisionId: string; expectedGeneration: number },
    signal?: AbortSignal,
  ): Promise<T> {
    return this.api.request(
      enterpriseServerPath(scope, cas ? `${segment}/${id(cas.recordId)}/revisions` : segment),
      {
        method: 'POST',
        body: {
          dataMode: scope.dataMode,
          fields,
          ...(cas
            ? {
                expectedRevisionId: id(cas.expectedRevisionId),
                expectedGeneration: cas.expectedGeneration,
              }
            : {}),
        },
        idempotencyKey: key,
        signal,
      },
    )
  }
  private read<T>(
    scope: EnterpriseScopeDto,
    segment: string,
    recordId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<T> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', id(revisionId))
    return this.api.request(
      `${enterpriseServerPath(scope, `${segment}/${id(recordId)}`)}?${query}`,
      { signal },
    )
  }
}
