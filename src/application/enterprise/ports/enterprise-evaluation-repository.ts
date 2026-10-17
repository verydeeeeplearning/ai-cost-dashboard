import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionRecord } from '@/domain/enterprise/decision-case'
import type { DecisionEvaluationDocument } from '@/application/enterprise/dtos/decision-evaluation'
import type { DecisionWorkflowEvaluationDocument } from '../dtos/decision-workflow-evaluation'
import type { StoredSupplyChainEvaluation } from '../dtos/supply-chain-evaluation'
import type {
  DecisionEvaluationOptionCandidate,
  DecisionEvaluationOptionsQuery,
} from '../dtos/decision-evaluation-options'

export interface StoredDecisionEvaluation extends EnterpriseScope {
  readonly id: string
  readonly caseRevisionId: string
  readonly document: DecisionEvaluationDocument
  readonly createdAt: string
  readonly createdBy: string
}
export interface StoredDecisionWorkflowEvaluation extends Omit<
  StoredDecisionEvaluation,
  'document'
> {
  readonly document: DecisionWorkflowEvaluationDocument
}

/** 현재 head와 별개인 고정 평가·선택 사건이다. 저장·감사·멱등 완료는 같은 UoW에서 실행한다. */
export interface EnterpriseEvaluationRepository {
  listDecisionEvaluationOptions(
    scope: EnterpriseScope,
    caseId: string,
    options: DecisionEvaluationOptionsQuery,
  ): Promise<{
    readonly items: readonly DecisionEvaluationOptionCandidate[]
    readonly nextCursor: string | null
  }>
  insertSupplyChain?(evaluation: StoredSupplyChainEvaluation): Promise<void>
  getSupplyChainById?(
    scope: EnterpriseScope,
    evaluationRunId: string,
  ): Promise<StoredSupplyChainEvaluation | null>
  listSupplyChainByCase?(
    scope: EnterpriseScope,
    caseId: string,
    limit: number,
  ): Promise<readonly StoredSupplyChainEvaluation[]>
  listWorkflowByCase(
    scope: EnterpriseScope,
    caseId: string,
    limit: number,
  ): Promise<readonly StoredDecisionWorkflowEvaluation[]>
  insertWorkflow(evaluation: StoredDecisionWorkflowEvaluation): Promise<void>
  getWorkflowById(
    scope: EnterpriseScope,
    evaluationRunId: string,
  ): Promise<StoredDecisionWorkflowEvaluation | null>
  insert(evaluation: StoredDecisionEvaluation): Promise<void>
  getById(scope: EnterpriseScope, evaluationRunId: string): Promise<StoredDecisionEvaluation | null>
  listByCaseRevision(
    scope: EnterpriseScope,
    caseRevisionId: string,
    limit: number,
  ): Promise<readonly StoredDecisionEvaluation[]>
  appendDecisionRecord(
    record: DecisionRecord,
    expectedCurrentDecisionRecordId: string | null,
  ): Promise<void>
  getCurrentDecisionRecord(scope: EnterpriseScope, caseId: string): Promise<DecisionRecord | null>
  getDecisionRecord(scope: EnterpriseScope, recordId: string): Promise<DecisionRecord | null>
}
