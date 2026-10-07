import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'

export type FixedDecisionTargetRevision =
  | { readonly type: 'service'; readonly revision: BusinessServiceRevision }
  | { readonly type: 'resource'; readonly revision: ResourcePoolRevision }
  | { readonly type: 'contract'; readonly revision: CommercialContractRevision }
  | { readonly type: 'portfolio'; readonly revision: PortfolioRevision }

/** 고정 ID만 조회합니다. 권한 교집합·현재 권리는 호출자의 접근 포트에서 별도로 검사합니다. */
export interface DecisionTargetReader {
  readRevision(
    scope: EnterpriseScope,
    target: DecisionTarget,
  ): Promise<FixedDecisionTargetRevision | null>
}
