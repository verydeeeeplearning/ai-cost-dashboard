import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import { ensureUniqueScenarioName } from '@/domain/platform/projects/scenario'
import { requireProject } from '../projects/project-context'

export async function requireScenario(
  tx: ProjectTransactionalPorts,
  context: RequestContext,
  id: string,
  action: PlatformAction,
  lock = false,
) {
  const decision = await checkOrganizationAccess(context.actor, action, id, (targetId, ids) =>
    tx.scenarios.findInOrganizations(targetId, ids),
  )
  if (!decision.ok) throw decision.error
  const project = await requireProject(tx, context, decision.resource.projectId, action, lock)
  const scenario = lock
    ? await tx.scenarios.lockForUpdate(project.organizationId, id)
    : decision.resource
  if (scenario === null) throw new PlatformError('NOT_FOUND')
  return { scenario, project }
}

export async function requireUniqueName(
  tx: ProjectTransactionalPorts,
  organizationId: string,
  projectId: string,
  name: string,
  excludeId?: string,
) {
  const existing = await tx.scenarios.findActiveByName(organizationId, projectId, name)
  ensureUniqueScenarioName(existing === null ? [] : [existing], projectId, name, excludeId)
}
