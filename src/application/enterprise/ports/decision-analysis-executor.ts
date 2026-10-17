import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisFixedInput,
  DecisionAnalysisKind,
  DecisionAnalysisParameters,
  DecisionAxisPolicyPin,
} from '@/domain/enterprise/analysis-job'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type {
  DecisionAnalysisJobResult,
  DecisionAnalysisOutput,
} from '../dtos/decision-analysis-jobs'

export interface LegacyEnqueueDecisionAnalysisJobInput {
  readonly scope: EnterpriseScope
  readonly commandId: string
  readonly caseId: string
  readonly expectedCaseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly comparisonEvaluationRunId?: string
  readonly analysisKind: Exclude<DecisionAnalysisKind, 'supply_chain_comparison'>
  readonly parameters: DecisionAnalysisParameters
  readonly axisPolicyPin?: DecisionAxisPolicyPin
}
export interface EnqueueSupplyChainAnalysisInput {
  readonly scope: EnterpriseScope
  readonly commandId: string
  readonly contractVersion: 'token-supply-chain/1'
  readonly caseId: string
  readonly expectedCaseRevisionId: string
  readonly expectedCostBasis: 'cash' | 'period_cost'
  readonly analysisKind: 'supply_chain_comparison'
  readonly scenarioIds?: readonly string[]
}
export type EnqueueDecisionAnalysisJobInput =
  LegacyEnqueueDecisionAnalysisJobInput | EnqueueSupplyChainAnalysisInput
export interface DecisionAnalysisInputResolver {
  prepare(
    context: RequestContext,
    input: EnqueueDecisionAnalysisJobInput,
  ): Promise<DecisionAnalysisFixedInput>
  requireAccess(
    context: RequestContext,
    input: DecisionAnalysisFixedInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ): Promise<void>
}
export interface DecisionAnalysisJobExecutor {
  /** 서버에서 고정 평가·원천을 다시 hydrate하며 계산은 호출자의 transaction 밖에서 실행합니다. */
  execute(
    context: RequestContext,
    input: DecisionAnalysisFixedInput,
  ): Promise<DecisionAnalysisOutput>
}

export interface DecisionAnalysisJobCodec {
  parseInput(raw: unknown): DecisionAnalysisFixedInput
  parseResult(raw: unknown): DecisionAnalysisJobResult
}
