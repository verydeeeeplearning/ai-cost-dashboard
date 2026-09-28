import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { archiveReason, withProjectTransaction } from '../projects/project-context'
import { scenarioDto } from '../projects/project-mappers'
import { requireScenario } from './scenario-context'

/** U36: 개정본·실행은 유지하고, 시나리오의 상태만 보관으로 바꾼다. */
export class ArchiveScenario {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  async execute(
    context: RequestContext,
    id: string,
    reason?: string,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    const normalizedReason = archiveReason(reason)
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const { scenario, project } = await requireScenario(tx, context, id, 'scenario.archive', true)
      if (scenario.status === 'archived') return scenarioDto(tx, scenario)
      assertProjectWritable(project)
      const changed = {
        ...scenario,
        status: 'archived' as const,
        archivedAt: context.now,
        archivedBy: context.actor.kind === 'user' ? context.actor.userId : '',
        updatedAt: context.now,
      }
      await tx.scenarios.update(changed)
      await tx.projects.update({ ...project, updatedAt: context.now })
      await recordAuditEvent(
        context,
        {
          organizationId: scenario.organizationId,
          action: 'scenario.archived',
          targetId: id,
          beforeRevisionId: scenario.latestRevisionId,
          reason: normalizedReason,
          details: {},
        },
        tx.audit,
      )
      return scenarioDto(tx, changed)
    })
  }
}
