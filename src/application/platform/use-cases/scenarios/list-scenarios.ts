import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ForkPurpose, ScenarioStatus } from '@/domain/platform/projects/scenario'
import { requirePage, requireProject, withProjectTransaction } from '../projects/project-context'
import { scenarioDto } from '../projects/project-mappers'

/** U28: 같은 프로젝트의 상태·복제 목적 조건으로 커서 목록을 읽는다. */
export class ListScenarios {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    projectId: string,
    query: {
      readonly status?: ScenarioStatus | 'all'
      readonly purpose?: ForkPurpose
      readonly limit: number
      readonly cursor?: string | null
    },
  ) {
    requirePage(query.limit, query.status)
    if (
      query.purpose !== undefined &&
      !['copy', 'experiment', 'price_refresh'].includes(query.purpose)
    )
      throw new PlatformError('VALIDATION_FAILED')
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const project = await requireProject(tx, context, projectId, 'scenario.read')
      const page = await tx.scenarios.listByProject(
        project.organizationId,
        projectId,
        query.status ?? 'active',
        query.limit,
        query.cursor,
        query.purpose,
      )
      const items = []
      for (const row of page.items) items.push(await scenarioDto(tx, row))
      return { items, nextCursor: page.nextCursor }
    })
  }
}
