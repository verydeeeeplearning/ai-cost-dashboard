import { PlatformError } from '@/application/platform/platform-errors'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { Permission } from '@/domain/platform/access/permissions'
import {
  requiredPermission,
  type PermissionRequirement,
  type PlatformAction,
} from '@/domain/platform/access/required-permission'

export type EnterpriseDataKind =
  | 'project'
  | 'billing'
  | 'measurement'
  | 'value'
  | 'commercial_contract'
  | 'price_contract'
  | 'organization_reference'

/** 공개 참조에는 조직 내부 자료나 그 파생값을 포함하지 않습니다. */
export type EnterpriseDataReference =
  | { readonly kind: 'public' }
  | {
      readonly kind: 'organization'
      readonly organizationId: string
      readonly dataKind: EnterpriseDataKind
    }

const DATA_READ_PERMISSIONS = {
  project: 'project.read',
  billing: 'billing.read',
  measurement: 'measurement.read',
  value: 'value.read',
  commercial_contract: 'commercial_contract.read',
} as const satisfies Readonly<
  Record<Exclude<EnterpriseDataKind, 'price_contract' | 'organization_reference'>, Permission>
>

function meetsOrganizationRequirement(
  requirement: PermissionRequirement,
  allowed: (permission: Permission) => boolean,
): boolean {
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
    case 'public':
    case 'valid_token':
    case 'platform_role':
      return false
  }
}

function accessError(
  actor: Actor,
  organizationId: string,
  action: PlatformAction,
  references: readonly EnterpriseDataReference[],
): PlatformError | null {
  if (actor.kind !== 'user') return new PlatformError('UNAUTHENTICATED')
  if (
    !actor.memberships.some((membership) => membership.organizationId === organizationId) ||
    references.some(
      (reference) =>
        reference.kind === 'organization' && reference.organizationId !== organizationId,
    )
  ) {
    return new PlatformError('NOT_FOUND')
  }
  const allowed = (permission: Permission) =>
    authorize(actor, permission, { kind: 'organization', organizationId }).allowed
  if (
    !allowed('enterprise.read') ||
    !meetsOrganizationRequirement(requiredPermission(action), allowed) ||
    !references.every(
      (reference) =>
        reference.kind === 'public' ||
        (reference.dataKind === 'price_contract' || reference.dataKind === 'organization_reference'
          ? meetsOrganizationRequirement(requiredPermission('contract.read'), allowed)
          : allowed(DATA_READ_PERMISSIONS[reference.dataKind])),
    )
  ) {
    return new PlatformError('FORBIDDEN')
  }
  return null
}

/**
 * 행동 권한과 모든 내부 입력의 읽기 권한을 같은 조직에서 확인합니다.
 * 호출 유스케이스는 현재 사용자와 membership을 DB에서 다시 조회한 actor를 전달해야 합니다.
 * 이 함수만으로 권한 회수나 동시 변경 처리를 보장하지 않습니다.
 */
export function requireEnterpriseAccess(
  actor: Actor,
  organizationId: string,
  action: PlatformAction,
  references: readonly EnterpriseDataReference[] = [],
): void {
  const error = accessError(actor, organizationId, action, references)
  if (error !== null) throw error
}

export interface EnterpriseFieldAccess<T> {
  readonly key: keyof T
  /** 금액·차액·비율·순위·원문이 참조한 내부 자료를 모두 명시합니다. */
  readonly references: readonly EnterpriseDataReference[]
}

/**
 * 허용 필드만 서버 응답에 포함하고, 명시하지 않은 필드는 반환하지 않습니다.
 * 원래 결과와 hash는 변경하지 않습니다. fingerprint와 출력 정책 표시는 호출자의 책임입니다.
 */
export function projectEnterpriseFields<T extends object>(
  actor: Actor,
  organizationId: string,
  data: T,
  fields: readonly EnterpriseFieldAccess<T>[],
): Partial<T> {
  requireEnterpriseAccess(actor, organizationId, 'enterprise.read')
  const result: Partial<T> = {}
  for (const field of fields) {
    if (accessError(actor, organizationId, 'enterprise.read', field.references) === null) {
      result[field.key] = data[field.key]
    }
  }
  return result
}
