import type { OrganizationSummary } from '@/application/platform/dtos/me'
import type { IdentityTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { PERMISSIONS, ROLE_PERMISSIONS } from '@/domain/platform/access/permissions'

/** 활성 구성원 자격의 조직을 가입 시각순으로 정리한다. */
export async function listOrganizationSummaries(
  tx: IdentityTransactionalPorts,
  userId: string,
): Promise<OrganizationSummary[]> {
  const memberships = await tx.memberships.listByUser(userId)
  const organizations: OrganizationSummary[] = []
  for (const membership of memberships) {
    const organization = await tx.organizations.findInOrganizations(membership.organizationId, [
      membership.organizationId,
    ])
    if (organization === null) continue
    const members = await tx.memberships.listByOrganization(organization.id)
    const allowed = new Set(membership.roles.flatMap((role) => ROLE_PERMISSIONS[role]))
    organizations.push({
      id: organization.id,
      name: organization.name,
      kind: organization.kind,
      roles: membership.roles,
      permissions: PERMISSIONS.filter((permission) => allowed.has(permission)),
      memberCount: members.filter((member) => member.status === 'active').length,
      joinedAt: membership.joinedAt.toISOString(),
      createdAt: organization.createdAt.toISOString(),
    })
  }
  return organizations.sort(
    (left, right) => left.joinedAt.localeCompare(right.joinedAt) || left.id.localeCompare(right.id),
  )
}
