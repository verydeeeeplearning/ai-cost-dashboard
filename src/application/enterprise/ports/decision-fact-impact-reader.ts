import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFactCostPin } from '@/domain/tca/decision-fact-cost-source'

export const MAX_DECISION_FACT_IMPACTS = 256
export interface DecisionFactImpact {
  readonly relation: 'pinned_input' | 'awaited_input'
  readonly kind: 'line' | 'ledger' | 'tca' | 'evaluation'
  readonly id: string
  readonly boundaryRevisionId: string
  readonly ledgerRevisionId: string | null
  readonly caseId: string | null
  readonly caseRevisionId: string | null
  readonly currentCaseRevision: boolean | null
  readonly archived: boolean | null
}
export interface DecisionFactImpactReader {
  /** 저장된 비용 행·전체 입력의 고정 및 미도착 명시 참조를 탐색하며 일부 결과를 완전한 영향으로 반환하지 않습니다. */
  find(
    scope: EnterpriseScope,
    pins: readonly DecisionFactCostPin[],
  ): Promise<readonly DecisionFactImpact[]>
}
