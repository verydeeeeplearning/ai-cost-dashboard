import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredScenario } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertQuota,
  type RevisionInputRequest,
  type RevisionWriter,
} from '@/application/platform/revision-writer'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { normalizeScenarioName } from '@/domain/platform/projects/scenario'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import { saveResult } from '../projects/project-mappers'
import { requireUniqueName } from './scenario-context'

export interface CreateScenarioRequest extends RevisionInputRequest {
  readonly name: string
  readonly source?: 'editor' | 'share_link' | 'public_link_copy'
}

/** U29: 프로젝트를 잠그고, 새 시나리오와 첫 개정본·계산·감사 기록을 함께 저장한다. */
export class CreateScenario {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
      readonly writer: RevisionWriter
    },
  ) {}
  execute(
    context: RequestContext,
    projectId: string,
    request: CreateScenarioRequest,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const project = await requireProject(tx, context, projectId, 'scenario.create', true)
        assertProjectWritable(project)
        const name = normalizeScenarioName(request.name)
        await requireUniqueName(tx, project.organizationId, projectId, name)
        assertQuota(
          'scenariosPerProject',
          await tx.scenarios.countByProject(project.organizationId, projectId),
        )
        const source = request.source ?? 'editor'
        if (!['editor', 'share_link', 'public_link_copy'].includes(source))
          throw new PlatformError('VALIDATION_FAILED')
        const prepared = await this.dependencies.writer.prepare(request, tx, {
          organizationId: project.organizationId,
          actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
          keptReleaseId: null,
        })
        const scenario: StoredScenario = {
          id: this.dependencies.ids.next(),
          organizationId: project.organizationId,
          projectId,
          name,
          status: 'active',
          latestRevisionId: null,
          latestRevisionNumber: 0,
          forkedFromRevisionId: null,
          forkPurpose: null,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedAt: null,
          archivedBy: null,
        }
        await tx.scenarios.insert(scenario)
        const saved = await this.dependencies.writer.write(context, scenario, prepared, tx, source)
        await tx.projects.update({ ...project, updatedAt: context.now })
        await recordAuditEvent(
          context,
          {
            organizationId: project.organizationId,
            action: 'scenario.created',
            targetId: scenario.id,
            afterRevisionId: saved.revision.id,
            details: { source },
          },
          tx.audit,
        )
        return saveResult(tx, saved)
      },
    )
  }
}
