import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { withProjectTransaction } from '../projects/project-context'
import { scenarioDto } from '../projects/project-mappers'
import { requireScenario, requireUniqueName } from './scenario-context'

/** U37: 복원할 활성 이름의 중복을 같은 프로젝트 잠금 안에서 확인한다. */
export class RestoreScenario {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string, transaction?: ProjectTransactionalPorts | null) {
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const { scenario, project } = await requireScenario(
        tx,
        context,
        id,
        'scenario.unarchive',
        true,
      )
      if (scenario.status === 'active') return scenarioDto(tx, scenario)
      assertProjectWritable(project)
      await requireUniqueName(tx, scenario.organizationId, project.id, scenario.name, id)
      const changed = {
        ...scenario,
        status: 'active' as const,
        archivedAt: null,
        archivedBy: null,
        updatedAt: context.now,
      }
      await tx.scenarios.update(changed)
      await tx.projects.update({ ...project, updatedAt: context.now })
      await recordAuditEvent(
        context,
        {
          organizationId: scenario.organizationId,
          action: 'scenario.restored',
          targetId: id,
          beforeRevisionId: scenario.latestRevisionId,
          details: {},
        },
        tx.audit,
      )
      return scenarioDto(tx, changed)
    })
  }
}
