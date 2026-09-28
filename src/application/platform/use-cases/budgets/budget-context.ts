import { checkOrganizationAccess } from '@/application/platform/access-guard'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import { requireProject } from '../projects/project-context'

export async function requireBaseline(
  tx: ProjectTransactionalPorts,
  context: RequestContext,
  id: string,
  action: PlatformAction,
  lock = false,
) {
  const access = await checkOrganizationAccess(context.actor, action, id, (target, ids) =>
    tx.baselines.findInOrganizations(target, ids),
  )
  if (!access.ok) throw access.error
  const project = await requireProject(tx, context, access.resource.projectId, action, lock)
  return { baseline: access.resource, project }
}
