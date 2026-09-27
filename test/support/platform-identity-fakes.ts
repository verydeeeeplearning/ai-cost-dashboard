import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { VerifiedProfile } from '@/application/platform/ports/identity-provider'
import type {
  StoredInvitation,
  StoredOrganizationUsage,
  StoredPlatformRole,
  StoredUser,
} from '@/application/platform/ports/repositories'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { Membership } from '@/domain/platform/organizations/membership'
import type { Organization } from '@/domain/platform/organizations/organization'

export interface IdentityFakeState {
  users: StoredUser[]
  organizations: Organization[]
  memberships: Membership[]
  invitations: StoredInvitation[]
  platformRoles: StoredPlatformRole[]
  usage: StoredOrganizationUsage[]
  auditEvents: NewAuditEvent[]
  webhookEvents: { svixId: string; eventType: string; receivedAt: Date }[]
}

function clone(state: IdentityFakeState): IdentityFakeState {
  return {
    users: state.users.map((row) => ({ ...row })),
    organizations: state.organizations.map((row) => ({ ...row })),
    memberships: state.memberships.map((row) => ({ ...row, roles: [...row.roles] })),
    invitations: state.invitations.map((row) => ({ ...row, roles: [...row.roles] })),
    platformRoles: state.platformRoles.map((row) => ({ ...row })),
    usage: state.usage.map((row) => ({ ...row })),
    auditEvents: [...state.auditEvents],
    webhookEvents: state.webhookEvents.map((row) => ({ ...row })),
  }
}

function ports(state: IdentityFakeState): IdentityTransactionalPorts {
  return {
    webhookEvents: {
      claim: async (svixId, eventType, receivedAt) => {
        if (state.webhookEvents.some((row) => row.svixId === svixId)) return false
        state.webhookEvents = state.webhookEvents.filter(
          (row) => row.receivedAt.getTime() >= receivedAt.getTime() - 30 * 24 * 60 * 60 * 1000,
        )
        state.webhookEvents.push({ svixId, eventType, receivedAt })
        return true
      },
    },
    users: {
      findById: async (id) => state.users.find((row) => row.id === id) ?? null,
      findByEmail: async (email) =>
        state.users.find((row) => row.email === email && row.deletedAt === null) ?? null,
      listByEmail: async (email) =>
        state.users.filter((row) => row.email === email && row.deletedAt === null),
      findByClerkUserId: async (clerkUserId) =>
        state.users.find((row) => row.clerkUserId === clerkUserId) ?? null,
      insertIfAbsent: async (input) => {
        if (state.users.some((row) => row.clerkUserId === input.clerkUserId)) return false
        state.users.push({
          id: input.id,
          clerkUserId: input.clerkUserId,
          email: input.email,
          displayName: input.displayName,
          profileSyncedAt: input.profileSyncedAt ?? null,
          deletedAt: null,
        })
        return true
      },
      updateProfile: async (id, email, displayName, syncedAt) => {
        state.users = state.users.map((row) =>
          row.id === id ? { ...row, email, displayName, profileSyncedAt: syncedAt } : row,
        )
      },
      deleteProfile: async (id, deletedAt) => {
        if (!state.users.some((row) => row.id === id && row.deletedAt === null)) return false
        state.users = state.users.map((row) =>
          row.id === id ? { ...row, email: null, displayName: null, deletedAt } : row,
        )
        return true
      },
    },
    organizations: {
      insert: async (organization) => {
        state.organizations.push(organization)
      },
      findInOrganizations: async (id, organizationIds) =>
        state.organizations.find((row) => row.id === id && organizationIds.includes(id)) ?? null,
      rename: async (id, name) => {
        state.organizations = state.organizations.map((row) =>
          row.id === id ? { ...row, name } : row,
        )
      },
      setKind: async (id, kind) => {
        state.organizations = state.organizations.map((row) =>
          row.id === id ? { ...row, kind } : row,
        )
      },
      lockForUpdate: async (id) => state.organizations.find((row) => row.id === id) ?? null,
    },
    memberships: {
      insert: async (membership) => {
        state.memberships.push(membership)
      },
      listByUser: async (userId) =>
        state.memberships.filter((row) => row.userId === userId && row.status === 'active'),
      listByOrganization: async (organizationId) =>
        state.memberships.filter((row) => row.organizationId === organizationId),
      findActive: async (organizationId, userId) =>
        state.memberships.find(
          (row) =>
            row.organizationId === organizationId &&
            row.userId === userId &&
            row.status === 'active',
        ) ?? null,
      findAny: async (organizationId, userId) =>
        state.memberships.find(
          (row) => row.organizationId === organizationId && row.userId === userId,
        ) ?? null,
      reactivate: async (organizationId, userId, roles, joinedAt) => {
        const row = state.memberships.find(
          (item) =>
            item.organizationId === organizationId &&
            item.userId === userId &&
            item.status === 'removed',
        )
        if (row === undefined) return false
        state.memberships = state.memberships.map((item) =>
          item === row ? { ...item, status: 'active', roles, joinedAt } : item,
        )
        return true
      },
      updateRoles: async (organizationId, userId, roles) => {
        const row = state.memberships.find(
          (item) =>
            item.organizationId === organizationId &&
            item.userId === userId &&
            item.status === 'active',
        )
        if (row === undefined) return false
        state.memberships = state.memberships.map((item) =>
          item === row ? { ...item, roles } : item,
        )
        return true
      },
      remove: async (organizationId, userId) => {
        const row = state.memberships.find(
          (item) =>
            item.organizationId === organizationId &&
            item.userId === userId &&
            item.status === 'active',
        )
        if (row === undefined) return false
        state.memberships = state.memberships.map((item) =>
          item === row ? { ...item, status: 'removed' } : item,
        )
        return true
      },
    },
    invitations: {
      findById: async (id) => state.invitations.find((row) => row.id === id) ?? null,
      listByOrganization: async (organizationId) =>
        state.invitations.filter((row) => row.organizationId === organizationId),
      listPendingByEmail: async (email) =>
        state.invitations.filter((row) => row.email === email && row.status === 'pending'),
      findInOrganizations: async (id, organizationIds) =>
        state.invitations.find(
          (row) => row.id === id && organizationIds.includes(row.organizationId),
        ) ?? null,
      findPending: async (organizationId, email) =>
        state.invitations.find(
          (row) =>
            row.organizationId === organizationId &&
            row.email === email &&
            row.status === 'pending',
        ) ?? null,
      insert: async (input) => {
        state.invitations.push({
          id: input.id,
          organizationId: input.organizationId,
          email: input.email,
          roles: input.roles,
          status: 'pending',
          invitedBy: input.invitedBy,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
        })
      },
      setStatus: async (id, status) => {
        const row = state.invitations.find((item) => item.id === id && item.status === 'pending')
        if (row === undefined) return false
        state.invitations = state.invitations.map((item) =>
          item === row ? { ...item, status } : item,
        )
        return true
      },
      revokeForDeletedAccount: async (id) => {
        const row = state.invitations.find((item) => item.id === id && item.status === 'pending')
        if (row === undefined) return false
        state.invitations = state.invitations.map((item) =>
          item === row ? { ...item, status: 'revoked', email: null } : item,
        )
        return true
      },
    },
    platformRoles: {
      listByUser: async (userId) => state.platformRoles.filter((row) => row.userId === userId),
      grant: async (userId, role, source, grantedBy, grantedAt) => {
        if (!state.platformRoles.some((row) => row.userId === userId && row.role === role)) {
          state.platformRoles.push({ userId, role, source, grantedBy, grantedAt })
        }
      },
      revoke: async (userId, role, source) => {
        state.platformRoles = state.platformRoles.filter(
          (row) => !(row.userId === userId && row.role === role && row.source === source),
        )
      },
    },
    usage: {
      insert: async (organizationId, now) => {
        state.usage.push({ organizationId, revisionCount: 0, storedBytes: 0, updatedAt: now })
      },
      find: async (organizationId) =>
        state.usage.find((row) => row.organizationId === organizationId) ?? null,
      lockForUpdate: async (organizationId) =>
        state.usage.find((row) => row.organizationId === organizationId) ?? null,
      add: async (organizationId, revisions, bytes) => {
        state.usage = state.usage.map((row) =>
          row.organizationId === organizationId
            ? {
                ...row,
                revisionCount: row.revisionCount + revisions,
                storedBytes: row.storedBytes + bytes,
              }
            : row,
        )
      },
    },
    audit: {
      append: async (event) => {
        state.auditEvents.push(event)
      },
      list: async (organizationId, query) => {
        const rows = state.auditEvents
          .map((event, index) => ({ ...event, id: index + 1 }))
          .filter((event) => event.organizationId === organizationId)
          .filter((event) => query.from === undefined || event.occurredAt >= query.from)
          .filter((event) => query.to === undefined || event.occurredAt <= query.to)
          .filter((event) => query.actions === undefined || query.actions.includes(event.action))
          .filter(
            (event) =>
              query.actorUserId === undefined ||
              (event.actor.kind === 'user' && event.actor.userId === query.actorUserId),
          )
          .filter(
            (event) =>
              query.cursor === undefined ||
              event.occurredAt < query.cursor.occurredAt ||
              (event.occurredAt.getTime() === query.cursor.occurredAt.getTime() &&
                event.id < query.cursor.id),
          )
          .sort(
            (left, right) =>
              right.occurredAt.getTime() - left.occurredAt.getTime() || right.id - left.id,
          )
        return rows.slice(0, query.limit)
      },
    },
    idempotency: { complete: async () => true },
  }
}

export function createIdentityFakes(): {
  readonly state: IdentityFakeState
  readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  readonly identityProvider: {
    profile: VerifiedProfile
    calls: number
    verifiedProfile(clerkUserId: string): Promise<VerifiedProfile>
  }
  readonly ids: { next(): string }
} {
  const state: IdentityFakeState = {
    users: [],
    organizations: [],
    memberships: [],
    invitations: [],
    platformRoles: [],
    usage: [],
    auditEvents: [],
    webhookEvents: [],
  }
  let sequence = 1
  return {
    state,
    unitOfWork: {
      run: async (work) => {
        const draft = clone(state)
        const result = await work(ports(draft))
        Object.assign(state, draft)
        return result
      },
    },
    identityProvider: {
      profile: { verifiedEmail: 'owner@example.com', displayName: '관리자' },
      calls: 0,
      async verifiedProfile() {
        this.calls += 1
        return this.profile
      },
    },
    ids: { next: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}` },
  }
}
