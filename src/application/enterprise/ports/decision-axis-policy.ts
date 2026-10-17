import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type { DecisionAxisPolicyDocument } from '../dtos/decision-sensitivity-axes'

export interface DecisionAxisPolicyCodec {
  parse(value: unknown): DecisionAxisPolicyDocument
}
export interface DecisionAxisProfileReader {
  /** 서버 선언과 정확한 부모 모델만 사용하며 가격에서 처리 용량을 추론하지 않습니다. */
  derive(
    context: RequestContext,
    model: DecisionAnalysisModel,
    transaction: EnterpriseReadPorts,
  ): Promise<DecisionAxisPolicyDocument>
}
