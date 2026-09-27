import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { PlatformError } from '@/application/platform/platform-errors'
import type { IdentityTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { Organization } from '@/domain/platform/organizations/organization'

/** 조직 범위 확인 뒤 현재 구성원 역할을 다시 조회하고, 변경 요청은 조직 행을 잠근다. */
export async function requireOrganization(
  tx: IdentityTransactionalPorts,
  context: RequestContext,
  organizationId: string,
  action: PlatformAction,
  lock = false,
): Promise<Organization> {
  const initial = await checkOrganizationAccess(
    context.actor,
    action,
    organizationId,
    async (id, ids) => {
      const organization = await tx.organizations.findInOrganizations(id, ids)
      return organization === null ? null : { ...organization, organizationId: organization.id }
    },
  )
  if (!initial.ok) throw initial.error
  const organization = lock
    ? await tx.organizations.lockForUpdate(organizationId)
    : initial.resource
  if (organization === null || context.actor.kind !== 'user') {
    throw new PlatformError('NOT_FOUND')
  }
  const current = await tx.memberships.findActive(organizationId, context.actor.userId)
  if (current === null) throw new PlatformError('NOT_FOUND')
  const freshActor = {
    ...context.actor,
    memberships: context.actor.memberships.map((membership) =>
      membership.organizationId === organizationId
        ? { organizationId, roles: current.roles }
        : membership,
    ),
  }
  const decision = await checkOrganizationAccess(freshActor, action, organizationId, async () => ({
    ...organization,
    organizationId: organization.id,
  }))
  if (!decision.ok) throw decision.error
  return organization
}
