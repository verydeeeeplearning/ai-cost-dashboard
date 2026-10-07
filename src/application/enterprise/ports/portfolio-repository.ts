import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { Portfolio, PortfolioRevision } from '@/domain/enterprise/portfolio'
import type {
  PortfolioAuthorizationRecord,
  PortfolioDecisionRecord,
} from '@/domain/enterprise/portfolio-authorization'
import type { PortfolioEvaluationDocument } from '../dtos/portfolio-evaluation'

export interface StoredPortfolioEvaluation extends EnterpriseScope {
  readonly id: string
  readonly portfolioRevisionId: string
  readonly createdAt: string
  readonly createdBy: string
  readonly document: PortfolioEvaluationDocument
}
export interface PortfolioRepository {
  getCurrentDecision(
    scope: EnterpriseScope,
    portfolioId: string,
  ): Promise<PortfolioDecisionRecord | null>
  getDecision(scope: EnterpriseScope, id: string): Promise<PortfolioDecisionRecord | null>
  getAuthorization(scope: EnterpriseScope, id: string): Promise<PortfolioAuthorizationRecord | null>
  getCurrentAuthorization(
    scope: EnterpriseScope,
    portfolioId: string,
  ): Promise<PortfolioAuthorizationRecord | null>
  insert(portfolio: Portfolio): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<Portfolio | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<PortfolioRevision | null>
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: PortfolioRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  insertEvaluation(evaluation: StoredPortfolioEvaluation): Promise<void>
  getEvaluation(scope: EnterpriseScope, id: string): Promise<StoredPortfolioEvaluation | null>
  /** 조회는 상태를 파생할 뿐 결정·승인 사건을 추가하지 않습니다. cursor는 필터·조직·mode에 묶습니다. */
  listEvaluations(
    scope: EnterpriseScope,
    input: {
      readonly portfolioId: string | null
      readonly limit: number
      readonly cursor: string | null
    },
  ): Promise<{
    readonly items: readonly StoredPortfolioEvaluation[]
    readonly nextCursor: string | null
  }>
  insertDecision(record: PortfolioDecisionRecord): Promise<void>
  insertAuthorization(
    record: PortfolioAuthorizationRecord,
    input: { readonly expectedCurrentAuthorizationId: string | null },
  ): Promise<boolean>
}
