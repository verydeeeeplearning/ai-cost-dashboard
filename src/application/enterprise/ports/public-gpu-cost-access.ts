import type { RequestContext } from '@/application/platform/request-context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
export interface PublicGpuCostAccess {
  requireAccess(
    c: RequestContext,
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<void>
}
