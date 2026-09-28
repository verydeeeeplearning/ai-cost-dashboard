import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireProject, withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

/** U24: 보관 여부와 관계없이 권한이 있는 프로젝트의 요약을 읽는다. */
export class GetProject {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string) {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) =>
      projectDto(tx, await requireProject(tx, context, id, 'project.read')),
    )
  }
}
