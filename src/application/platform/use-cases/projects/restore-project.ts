import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { restoreProject } from '@/domain/platform/projects/project'
import { requireProject, withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

/** U27: 프로젝트 상태만 복원하며, 하위 시나리오의 보관 상태는 유지한다. */
export class RestoreProject {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string, transaction?: ProjectTransactionalPorts | null) {
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const project = await requireProject(tx, context, id, 'project.unarchive', true)
      if (project.status === 'active') return projectDto(tx, project)
      const changed = {
        ...restoreProject(project),
        archivedAt: null,
        archivedBy: null,
        updatedAt: context.now,
      }
      await tx.projects.update(changed)
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'project.restored',
          targetId: id,
          details: {},
        },
        tx.audit,
      )
      return projectDto(tx, changed)
    })
  }
}
