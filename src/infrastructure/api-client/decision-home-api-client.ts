import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  DecisionWorkItemDto,
  DecisionWorkAssigneeOptions,
  ManageDecisionWorkItemInput,
  DecisionWorkItemFilter,
} from '@/application/enterprise/dtos/decision-work-items'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'
export interface DecisionHomeWorkItemDetail {
  readonly item: DecisionWorkItemDto
  readonly assigneeOptions: DecisionWorkAssigneeOptions
}
const base = (scope: EnterpriseScopeDto) => {
  if (!['demo', 'customer'].includes(scope.dataMode))
    throw new TypeError('자료 모드를 선택해야 합니다.')
  return `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/work-items`
}
/** 담당·기한·상태의 기대 개정과 같은 사용자 명령 키를 보호 API에 전달합니다. */
export class DecisionHomeApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(
    scope: EnterpriseScopeDto,
    filter: DecisionWorkItemFilter = 'all',
    options: { readonly cursor?: string; readonly signal?: AbortSignal } = {},
  ): Promise<DecisionHomeDto> {
    base(scope)
    const query = new URLSearchParams({ dataMode: scope.dataMode, filter, limit: '25' })
    if (options.cursor !== undefined) query.set('cursor', options.cursor)
    return this.api.request(
      `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/views/decision-home?${query}`,
      enterpriseCancellation(options.signal),
    )
  }
  detail(
    scope: EnterpriseScopeDto,
    workItemId: string,
    signal?: AbortSignal,
  ): Promise<DecisionHomeWorkItemDetail> {
    return this.api.request(
      `${base(scope)}/${enterpriseId(workItemId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
  manage(
    input: ManageDecisionWorkItemInput,
    signal?: AbortSignal,
  ): Promise<DecisionHomeWorkItemDetail> {
    const { scope, workItemId, commandId, ...body } = input
    return this.api.request(`${base(scope)}/${enterpriseId(workItemId)}/manage`, {
      method: 'POST',
      body: { ...body, dataMode: scope.dataMode },
      idempotencyKey: commandId,
      ...enterpriseCancellation(signal),
    })
  }
}
