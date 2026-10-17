import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionMonitorSpecification } from '../dtos/decision-monitor-samples'
export interface DecisionMonitorRegistrationTransaction {
  requireRegistered?(
    context: RequestContext,
    specification: DecisionMonitorSpecification,
  ): Promise<void>
  requireCurrentAccess(context: RequestContext, scope: EnterpriseScope): Promise<void>
  register(
    context: RequestContext,
    specification: DecisionMonitorSpecification,
  ): Promise<DecisionMonitorSpecification>
}
export interface DecisionMonitorRegistrationUnitOfWork {
  writeSnapshot<T>(work: (tx: DecisionMonitorRegistrationTransaction) => Promise<T>): Promise<T>
}
/** 합성 기업의 서버 운영 설정을 고정합니다. HTTP 요청은 원천 수치나 cohort를 제공하지 않습니다. */
export interface SyntheticDecisionMonitorFeed {
  get(scope: EnterpriseScope, feedId: string): Promise<readonly DecisionMonitorSpecification[]>
}
