import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredProject } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertQuota } from '@/application/platform/revision-writer'
import { normalizeProjectFields, type ProjectCurrency } from '@/domain/platform/projects/project'
import { requireOrganization } from '../organizations/require-organization'
import { withProjectTransaction } from './project-context'
import { projectDto } from './project-mappers'

export interface CreateProjectRequest {
  readonly organizationId: string
  readonly name: string
  readonly purpose?: string
  readonly client?: string
  readonly defaultCurrency: ProjectCurrency
}

/** U23: 조직 사용량 행을 잠그고, 프로젝트와 감사 기록을 함께 만든다. */
export class CreateProject {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
    },
  ) {}
  execute(
    context: RequestContext,
    request: CreateProjectRequest,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        await requireOrganization(tx, context, request.organizationId, 'project.create', true)
        if (!(await tx.usage.lockForUpdate(request.organizationId)))
          throw new PlatformError('INTEGRITY_VIOLATION')
        assertQuota(
          'projectsPerOrganization',
          await tx.projects.countByOrganization(request.organizationId),
        )
        if (!['USD', 'KRW'].includes(request.defaultCurrency))
          throw new PlatformError('VALIDATION_FAILED')
        const fields = normalizeProjectFields(
          request.name,
          request.purpose ?? '',
          request.client ?? '',
        )
        const project: StoredProject = {
          ...fields,
          id: this.dependencies.ids.next(),
          organizationId: request.organizationId,
          defaultCurrency: request.defaultCurrency,
          status: 'active',
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedBy: null,
          archivedAt: null,
        }
        await tx.projects.insert(project)
        await recordAuditEvent(
          context,
          {
            organizationId: project.organizationId,
            action: 'project.created',
            targetId: project.id,
            details: {},
          },
          tx.audit,
        )
        return projectDto(tx, project)
      },
    )
  }
}
