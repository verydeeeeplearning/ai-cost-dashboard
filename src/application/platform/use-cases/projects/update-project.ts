import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertProjectWritable,
  normalizeProjectFields,
  type ProjectCurrency,
} from '@/domain/platform/projects/project'
import { requireProject, withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

export interface UpdateProjectRequest {
  readonly name?: string
  readonly purpose?: string
  readonly client?: string
  readonly defaultCurrency?: ProjectCurrency
}

/** U25: 지정한 필드만 변경하고, 바뀐 필드 이름을 감사 기록에 남긴다. */
export class UpdateProject {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    id: string,
    patch: UpdateProjectRequest,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    const keys = Object.keys(patch) as (keyof UpdateProjectRequest)[]
    if (
      keys.length === 0 ||
      keys.some(
        (key) =>
          !['name', 'purpose', 'client', 'defaultCurrency'].includes(key) ||
          patch[key] === undefined,
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const project = await requireProject(tx, context, id, 'project.update', true)
      assertProjectWritable(project)
      if (patch.defaultCurrency !== undefined && !['USD', 'KRW'].includes(patch.defaultCurrency))
        throw new PlatformError('VALIDATION_FAILED')
      const changed = {
        ...project,
        ...patch,
        ...normalizeProjectFields(
          patch.name ?? project.name,
          patch.purpose ?? project.purpose,
          patch.client ?? project.client,
        ),
        updatedAt: context.now,
      }
      await tx.projects.update(changed)
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'project.updated',
          targetId: id,
          details: { fields: keys.filter((key) => project[key] !== changed[key]).sort() },
        },
        tx.audit,
      )
      return projectDto(tx, changed)
    })
  }
}
