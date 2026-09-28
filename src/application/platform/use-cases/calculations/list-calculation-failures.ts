import type { CalculationFailureDto } from '@/application/platform/dtos/calculations'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CursorPage } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '../organizations/require-organization'
import { requirePage, withProjectTransaction } from '../projects/project-context'
import { runSummary } from '../projects/project-mappers'

/** U42: 조직 관리 권한으로 실패 코드와 대상 이름을 조회한다. */
export class ListCalculationFailures {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(
    context: RequestContext,
    organizationId: string,
    query: { readonly limit: number; readonly cursor?: string | null },
  ): Promise<CursorPage<CalculationFailureDto>> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      await requireOrganization(tx, context, organizationId, 'calculation.failure_list')
      requirePage(query.limit)
      const page = await tx.runs.listFailures(organizationId, query.limit, query.cursor)
      const items = await Promise.all(
        page.items.map(async (run) => {
          const revision = await tx.revisions.findInOrganizations(run.revisionId, [organizationId])
          const scenario =
            revision === null
              ? null
              : await tx.scenarios.findInOrganizations(revision.scenarioId, [organizationId])
          const project =
            scenario === null
              ? null
              : await tx.projects.findInOrganizations(scenario.projectId, [organizationId])
          if (revision === null || scenario === null || project === null)
            throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            run: runSummary(run),
            project: { id: project.id, name: project.name },
            scenario: { id: scenario.id, name: scenario.name },
            revision: { id: revision.id, number: revision.number },
          }
        }),
      )
      return { items, nextCursor: page.nextCursor }
    })
  }
}
