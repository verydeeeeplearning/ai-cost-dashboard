import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { assertScenarioWritable, normalizeScenarioName } from '@/domain/platform/projects/scenario'
import { withProjectTransaction } from '../projects/project-context'
import { scenarioDto } from '../projects/project-mappers'
import { requireScenario, requireUniqueName } from './scenario-context'

/** U31: 프로젝트 잠금 안에서 활성 이름의 중복을 확인하고 변경한다. */
export class RenameScenario {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(
    context: RequestContext,
    id: string,
    name: string,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const { scenario, project } = await requireScenario(tx, context, id, 'scenario.rename', true)
      assertProjectWritable(project)
      assertScenarioWritable(scenario)
      const normalized = normalizeScenarioName(name)
      await requireUniqueName(tx, project.organizationId, project.id, normalized, id)
      const changed = { ...scenario, name: normalized, updatedAt: context.now }
      await tx.scenarios.update(changed)
      await tx.projects.update({ ...project, updatedAt: context.now })
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'scenario.renamed',
          targetId: id,
          details: {},
        },
        tx.audit,
      )
      return scenarioDto(tx, changed)
    })
  }
}
