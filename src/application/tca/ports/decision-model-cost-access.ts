import type { RequestContext } from '@/application/platform/request-context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'

/** 고정 모델과 부모 평가의 현재 전체 원천 권리를 같은 snapshot에서 확인합니다. */
export interface DecisionModelCostAccessReader {
  requireAccess(
    context: RequestContext,
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<void>
}
