import type { Organization } from '@/domain/platform/organizations/organization'
import type { Membership } from '@/domain/platform/organizations/membership'
import type { Invitation } from '@/domain/platform/organizations/invitation'
import type { OrganizationRole, PlatformRole } from '@/domain/platform/access/roles'

/** 대상 ID와 허용한 조직 ID로만 조회하는 저장소의 공통 계약이다. */
export interface OrganizationScopedRepository<T extends { readonly organizationId: string }> {
  findInOrganizations(id: string, organizationIds: readonly string[]): Promise<T | null>
}

export interface StoredUser {
  readonly id: string
  readonly clerkUserId: string
  readonly email: string | null
  readonly displayName: string | null
  readonly profileSyncedAt: Date | null
  readonly deletedAt: Date | null
}

export interface UserRepository {
  findById(id: string, lockForUpdate?: boolean): Promise<StoredUser | null>
  findByEmail(email: string): Promise<StoredUser | null>
  listByEmail(email: string): Promise<readonly StoredUser[]>
  findByClerkUserId(clerkUserId: string): Promise<StoredUser | null>
  insertIfAbsent(
    user: Pick<StoredUser, 'id' | 'clerkUserId' | 'email' | 'displayName'> & {
      readonly profileSyncedAt?: Date
    },
  ): Promise<boolean>
  updateProfile(
    id: string,
    email: string | null,
    displayName: string | null,
    syncedAt: Date,
  ): Promise<void>
  deleteProfile(id: string, deletedAt: Date): Promise<boolean>
}

export interface OrganizationRepository {
  insert(organization: Organization): Promise<void>
  findInOrganizations(id: string, organizationIds: readonly string[]): Promise<Organization | null>
  rename(id: string, name: string): Promise<void>
  setKind(id: string, kind: Organization['kind']): Promise<void>
  lockForUpdate(id: string): Promise<Organization | null>
}

export interface MembershipRepository {
  insert(membership: Membership): Promise<void>
  listByUser(userId: string): Promise<readonly Membership[]>
  listByOrganization(organizationId: string): Promise<readonly Membership[]>
  findActive(organizationId: string, userId: string): Promise<Membership | null>
  findAny(organizationId: string, userId: string): Promise<Membership | null>
  reactivate(
    organizationId: string,
    userId: string,
    roles: readonly OrganizationRole[],
    joinedAt: Date,
  ): Promise<boolean>
  updateRoles(
    organizationId: string,
    userId: string,
    roles: readonly OrganizationRole[],
  ): Promise<boolean>
  remove(organizationId: string, userId: string, removedAt: Date): Promise<boolean>
}

export interface StoredInvitation extends Omit<Invitation, 'email'> {
  readonly email: string | null
  readonly invitedBy: string
  readonly createdAt: Date
}

export interface InvitationRepository extends OrganizationScopedRepository<StoredInvitation> {
  findById(id: string): Promise<StoredInvitation | null>
  listByOrganization(organizationId: string): Promise<readonly StoredInvitation[]>
  listPendingByEmail(email: string): Promise<readonly StoredInvitation[]>
  findPending(organizationId: string, email: string): Promise<StoredInvitation | null>
  insert(input: {
    readonly id: string
    readonly organizationId: string
    readonly email: string
    readonly roles: readonly OrganizationRole[]
    readonly invitedBy: string
    readonly createdAt: Date
    readonly expiresAt: Date
  }): Promise<void>
  setStatus(
    id: string,
    status: Exclude<Invitation['status'], 'pending'>,
    respondedBy: string,
    respondedAt: Date,
  ): Promise<boolean>
  revokeForDeletedAccount(id: string): Promise<boolean>
}

export interface StoredPlatformRole {
  readonly userId: string
  readonly role: PlatformRole
  readonly source: 'environment' | 'admin'
  readonly grantedBy: string | null
  readonly grantedAt: Date
}

export interface PlatformRoleRepository {
  listByUser(userId: string): Promise<readonly StoredPlatformRole[]>
  grant(
    userId: string,
    role: PlatformRole,
    source: StoredPlatformRole['source'],
    grantedBy: string | null,
    grantedAt: Date,
  ): Promise<void>
  revoke(userId: string, role: PlatformRole, source: StoredPlatformRole['source']): Promise<void>
}

export interface StoredOrganizationUsage {
  readonly organizationId: string
  readonly revisionCount: number
  readonly storedBytes: number
  readonly updatedAt: Date
}

export interface OrganizationUsageRepository {
  insert(organizationId: string, now: Date): Promise<void>
  find(organizationId: string): Promise<StoredOrganizationUsage | null>
  lockForUpdate(organizationId: string): Promise<StoredOrganizationUsage | null>
  add(organizationId: string, revisions: number, bytes: number): Promise<void>
}
