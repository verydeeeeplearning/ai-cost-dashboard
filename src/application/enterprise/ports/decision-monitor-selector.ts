import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFollowupSample } from '../dtos/decision-followup-sample'

export interface DecisionMonitorSelector {
  /** 같은 scope·service·metric의 현재 condition head를 한도 안에서 읽고, 현재 처리할 수 있는 monitor ID만 반환합니다. */
  currentForSample(
    context: RequestContext,
    scope: EnterpriseScope,
    sample: DecisionFollowupSample,
  ): Promise<readonly string[]>
}
