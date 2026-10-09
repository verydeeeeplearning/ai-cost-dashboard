import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ServiceWorkloadBindingRevision } from '@/domain/enterprise/service-workload-binding'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
import {
  allocatedLegacyCost,
  legacyServiceAllocation,
  legacyServiceAllocationTags,
} from '@/domain/tca/legacy-service-allocation'
import { projectLegacyPlanCostLines } from './project-legacy-plan-cost-lines'

/** 기존 불변 project projector를 사용한 뒤 고정 서비스 매핑 비중만 별도 적용한다. */
export async function projectLegacyPlanServiceCostLines(
  projection: LegacyPlanProjectionRecord,
  boundary: CostBoundaryRevision,
  periodIds: readonly string[],
  bindings: readonly ServiceWorkloadBindingRevision[],
  server: Parameters<typeof projectLegacyPlanCostLines>[3],
) {
  const lines = await projectLegacyPlanCostLines(
    projection,
    {
      ...boundary,
      target: {
        type: 'project',
        projectId: projection.projectId,
        workloadIds: projection.classificationRevisions.map((c) => c.projectWorkloadId),
      },
    },
    periodIds,
    server,
  )
  return Promise.all(
    lines.map(async (line) => {
      const row = projection.rows.find((r) => r.rowKey === line.sourceProjection!.rowKey)!
      const rowBindings = bindings.filter((b) =>
        row.projectWorkloadIds.includes(b.projectWorkloadId),
      )
      const allocation = legacyServiceAllocation(projection, row, boundary, rowBindings)
      const value = {
        ...line,
        originalAmount: allocatedLegacyCost(row.calculation.cost, allocation.share),
        tags: [...line.tags, ...legacyServiceAllocationTags(allocation)],
        assumptions: [
          ...line.assumptions,
          '고정 업무 매핑의 동일 서비스 비중을 적용했으며 실제 청구·절감액이 아닙니다.',
        ],
      }
      const wire = JSON.parse(JSON.stringify(value)) as Record<string, unknown>
      delete wire.payloadHash
      return { ...value, payloadHash: await server.hasher.sha256Hex(canonicalJson(wire)) }
    }),
  )
}
