import type { BaselineListDto } from '@/application/platform/dtos/budgets'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import { baselineDto } from './budget-mappers'

export class ListBudgetBaselines {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, projectId: string): Promise<BaselineListDto> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const project = await requireProject(tx, context, projectId, 'budget.read')
      const rows = await tx.baselines.listByProject(project.organizationId, project.id)
      const current = await tx.baselines.findCurrent(project.organizationId, project.id)
      const history = []
      for (const row of rows) history.push(await baselineDto(tx, row))
      return { current: current ? await baselineDto(tx, current) : null, history }
    })
  }
}
