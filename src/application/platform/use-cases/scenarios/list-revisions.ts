import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requirePage, withProjectTransaction } from '../projects/project-context'
import { revisionSummary } from '../projects/project-mappers'
import { requireScenario } from './scenario-context'

/** U33: 개정 번호의 역순으로 최신 실행 요약과 함께 읽는다. */
export class ListRevisions {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    scenarioId: string,
    query: { readonly limit: number; readonly cursor?: string | null },
  ) {
    requirePage(query.limit)
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const { scenario } = await requireScenario(tx, context, scenarioId, 'revision.read')
      const page = await tx.revisions.listByScenario(
        scenario.organizationId,
        scenarioId,
        query.limit,
        query.cursor,
      )
      const items = []
      for (const revision of page.items) items.push(await revisionSummary(tx, revision))
      return { items, nextCursor: page.nextCursor }
    })
  }
}
