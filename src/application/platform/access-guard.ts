import { PlatformError } from './platform-errors'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import {
  requiredPermission,
  type PermissionRequirement,
  type PlatformAction,
} from '@/domain/platform/access/required-permission'

export type AccessDecision<T> =
  | { readonly ok: true; readonly resource: T }
  | {
      readonly ok: false
      readonly error: PlatformError
      readonly reason: 'unauthenticated' | 'not_found' | 'not_member' | 'missing_permission'
    }

export interface OrganizationResource {
  readonly organizationId: string
}

/** 조회 포트는 행위자가 속한 조직의 ID만 받고, 대상이 없거나 다른 조직이면, null을 반환한다. */
export async function checkOrganizationAccess<T extends OrganizationResource>(
  actor: Actor,
  action: PlatformAction,
  targetId: string,
  findInOrganizations: (targetId: string, organizationIds: readonly string[]) => Promise<T | null>,
): Promise<AccessDecision<T>> {
  if (actor.kind !== 'user') {
    return {
      ok: false,
      error: new PlatformError('UNAUTHENTICATED'),
      reason: 'unauthenticated',
    }
  }
  const organizationIds = actor.memberships.map((membership) => membership.organizationId)
  const resource = await findInOrganizations(targetId, organizationIds)
  if (resource === null || !organizationIds.includes(resource.organizationId)) {
    return { ok: false, error: new PlatformError('NOT_FOUND'), reason: 'not_found' }
  }
  const requirement = requiredPermission(action)
  if (!meetsRequirement(actor, requirement, resource.organizationId)) {
    return {
      ok: false,
      error: new PlatformError('FORBIDDEN'),
      reason: 'missing_permission',
    }
  }
  return { ok: true, resource }
}

function meetsRequirement(
  actor: Extract<Actor, { kind: 'user' }>,
  requirement: PermissionRequirement,
  organizationId: string,
): boolean {
  const allowed = (permission: Parameters<typeof authorize>[1]) =>
    authorize(actor, permission, { kind: 'organization', organizationId }).allowed
  switch (requirement.kind) {
    case 'permission':
      return allowed(requirement.permission)
    case 'all_permissions':
      return requirement.permissions.every(allowed)
    case 'any_permission':
      return requirement.permissions.some(allowed)
    case 'active_membership':
      return true
    case 'verified_email':
      return actor.verifiedEmail !== null
    case 'public':
    case 'valid_token':
    case 'platform_role':
      return false
  }
}
