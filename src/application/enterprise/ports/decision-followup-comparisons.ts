import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
  DecisionFollowupHydratedInputs,
} from '../dtos/decision-followup-comparison'
import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentWriteAccessReader,
} from './current-access-reader'
import type { DecisionFollowupSample } from '../dtos/decision-followup-sample'

/** 어댑터는 현재 원천 권리·보존·선택/실행/정정·cohort 범위와 모든 명시 ID/hash를 검사합니다. */
export interface DecisionFollowupSourceReader {
  hydrate(
    context: RequestContext,
    selection: CreateDecisionFollowupComparison,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<DecisionFollowupHydratedInputs>
  requireCurrentSources(
    context: RequestContext,
    document: DecisionFollowupComparisonDocument,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<readonly string[] | void>
}
export interface DecisionFollowupComparisonReader {
  getById(scope: EnterpriseScope, id: string): Promise<DecisionFollowupComparisonDocument | null>
  findCommand(
    scope: EnterpriseScope,
    caseId: string,
    actorId: string,
    logicalCommandId: string,
  ): Promise<DecisionFollowupComparisonDocument | null>
  list(
    scope: EnterpriseScope,
    input: { caseId: string; decisionRecordId: string; limit: number },
  ): Promise<readonly DecisionFollowupComparisonDocument[]>
}
export interface DecisionFollowupComparisonRepository extends DecisionFollowupComparisonReader {
  insert(document: DecisionFollowupComparisonDocument): Promise<void>
}
export interface DecisionFollowupReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly sources: DecisionFollowupSourceReader
  readonly comparisons: DecisionFollowupComparisonReader
}
export interface DecisionFollowupWritePorts extends Omit<
  DecisionFollowupReadPorts,
  'currentAccess' | 'comparisons'
> {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly comparisons: DecisionFollowupComparisonRepository
  readonly audit: {
    recordComparison(
      context: RequestContext,
      document: DecisionFollowupComparisonDocument,
    ): Promise<void>
  }
  /** 새 문서 저장 transaction에서만 호출합니다. comparison 산술은 consumer에서 다시 계산하지 않습니다. */
  readonly sampleConsumer?: {
    observe(context: RequestContext, samples: readonly DecisionFollowupSample[]): Promise<void>
  }
}
export interface DecisionFollowupUnitOfWork {
  readSnapshot<T>(work: (ports: DecisionFollowupReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (ports: DecisionFollowupWritePorts) => Promise<T>): Promise<T>
}
