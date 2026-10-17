import type { SupplyChainFollowupProjection } from '@/domain/enterprise/supply-chain-followup'
import type { StoredSupplyChainEvaluation } from './supply-chain-evaluation'

export interface SupplyChainFollowupDto {
  readonly format: 'ai-cost-dashboard/token-supply-chain-followup-view'
  readonly version: 1
  /** 예상값·등록 원천·성공 receipt를 고정 문서 그대로 보존합니다. */
  readonly expectedEvaluation: StoredSupplyChainEvaluation
  readonly alternativeRevisionId: string
  readonly result: SupplyChainFollowupProjection
  readonly requiresCurrentAccessCheck: true
}
