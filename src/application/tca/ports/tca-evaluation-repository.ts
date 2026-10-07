import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ResultDocument3 } from '../documents'

export interface TcaEvaluationRecord extends EnterpriseScope {
  readonly id: string
  readonly createdBy: string
  readonly createdAt: string
  readonly document: ResultDocument3
}
export interface TcaEvaluationRepository {
  getById(scope: EnterpriseScope, id: string): Promise<TcaEvaluationRecord | null>
  findByInputHash(scope: EnterpriseScope, inputHash: string): Promise<TcaEvaluationRecord | null>
  insert(record: TcaEvaluationRecord): Promise<void>
}
