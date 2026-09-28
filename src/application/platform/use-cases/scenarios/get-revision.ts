import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { withProjectTransaction } from '../projects/project-context'
import { revisionDetail } from '../projects/project-mappers'
import { requireScenario } from './scenario-context'

/** U34: 특정 개정과 최신 개정의 읽기는 저장 상태와 관계없이 조직 권한을 확인한다. */
export class GetRevision {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string) {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const access = await checkOrganizationAccess(
        context.actor,
        'revision.read',
        id,
        (target, ids) => tx.revisions.findInOrganizations(target, ids),
      )
      if (!access.ok) throw access.error
      await requireScenario(tx, context, access.resource.scenarioId, 'revision.read')
      return revisionDetail(tx, access.resource)
    })
  }
  latest(context: RequestContext, scenarioId: string) {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const { scenario } = await requireScenario(tx, context, scenarioId, 'revision.read')
      const revision =
        scenario.latestRevisionId === null
          ? null
          : await tx.revisions.findInOrganizations(scenario.latestRevisionId, [
              scenario.organizationId,
            ])
      if (revision === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return revisionDetail(tx, revision)
    })
  }
}
