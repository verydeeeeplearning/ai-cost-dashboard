import type { EnterpriseScope } from '@/domain/enterprise/context'

/** 검토·선택에 필요한 고정 참조입니다. 그래프나 새 평가 결과를 만들지 않습니다. */
export interface FixedDecisionReviewBasis {
  readonly context: EnterpriseScope & {
    readonly caseId: string
    readonly caseRevisionId: string
    readonly evaluationRunId: string
  }
  readonly basis: { readonly fingerprint: string }
  readonly table: readonly { readonly alternativeRevisionId: string }[]
  readonly decisionCase: {
    readonly alternatives: readonly { readonly id: string; readonly name: string }[]
  }
}
