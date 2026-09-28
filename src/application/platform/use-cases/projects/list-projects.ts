import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ProjectStatus } from '@/domain/platform/projects/project'
import { requireOrganization } from '../organizations/require-organization'
import { requirePage, withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

/** U22: 현재 자격을 다시 확인한 조직의 프로젝트만 하나의 커서로 조회한다. */
export class ListProjects {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    query: {
      readonly organizationId?: string
      readonly status?: ProjectStatus | 'all'
      readonly limit: number
      readonly cursor?: string | null
    },
  ) {
    requirePage(query.limit, query.status)
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const ids =
        query.organizationId === undefined
          ? context.actor.kind === 'user'
            ? context.actor.memberships.map((row) => row.organizationId)
            : []
          : [query.organizationId]
      for (const id of ids) await requireOrganization(tx, context, id, 'project.read')
      const page = await tx.projects.listInOrganizations(
        ids,
        query.status ?? 'active',
        query.limit,
        query.cursor,
      )
      const items = []
      for (const project of page.items) items.push(await projectDto(tx, project))
      return { items, nextCursor: page.nextCursor }
    })
  }
}
