import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { archiveProject } from '@/domain/platform/projects/project'
import { archiveReason, requireProject, withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

/** U26: 이미 보관한 프로젝트의 반복 요청은 감사 기록을 다시 만들지 않는다. */
export class ArchiveProject {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    id: string,
    reason?: string,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    const normalizedReason = archiveReason(reason)
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const project = await requireProject(tx, context, id, 'project.archive', true)
      if (project.status === 'archived') return projectDto(tx, project)
      const changed = {
        ...archiveProject(project),
        archivedAt: context.now,
        archivedBy: context.actor.kind === 'user' ? context.actor.userId : '',
        updatedAt: context.now,
      }
      await tx.projects.update(changed)
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'project.archived',
          targetId: id,
          reason: normalizedReason,
          details: {},
        },
        tx.audit,
      )
      return projectDto(tx, changed)
    })
  }
}
