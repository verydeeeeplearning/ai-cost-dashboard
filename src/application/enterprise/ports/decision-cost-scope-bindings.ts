import type { RequestContext } from '@/application/platform/request-context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseDataReference } from '../access'
export interface DecisionCostScopeBindingReader {
  /** 무결성 조회입니다. 반환 원천은 응답 직전의 현재 용도/권리/보존 검사에 포함해야 합니다. */
  inspect(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    at?: string,
  ): Promise<{
    references: readonly EnterpriseDataReference[]
    source: {
      context: EnterpriseEvidenceContext
      sourceRevisionId: string
      captureRevisionId: string
    }
    additionalSources?: readonly {
      context: EnterpriseEvidenceContext
      sourceRevisionId: string
      captureRevisionId: string
    }[]
  }>
  requireFixedAccess(
    c: RequestContext,
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<readonly EnterpriseDataReference[]>
}
