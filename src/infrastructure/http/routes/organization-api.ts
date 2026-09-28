import { z } from 'zod'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { IdentityProvider } from '@/application/platform/ports/identity-provider'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { AuditListQuery, ActivityGroup } from '@/application/platform/ports/audit-log'
import type { AuditEventView } from '@/application/platform/dtos/activity'
import { EnsureCurrentUser } from '@/application/platform/use-cases/identity/ensure-current-user'
import { GetCurrentUser } from '@/application/platform/use-cases/identity/get-current-user'
import { AcceptInvitation } from '@/application/platform/use-cases/organizations/accept-invitation'
import { ChangeMemberRoles } from '@/application/platform/use-cases/organizations/change-member-roles'
import { CreateInvitation } from '@/application/platform/use-cases/organizations/create-invitation'
import { DeclineInvitation } from '@/application/platform/use-cases/organizations/decline-invitation'
import { ListAuditEvents } from '@/application/platform/use-cases/organizations/list-audit-events'
import { ListMembers } from '@/application/platform/use-cases/organizations/list-members'
import { ListMyInvitations } from '@/application/platform/use-cases/organizations/list-my-invitations'
import { ListMyOrganizations } from '@/application/platform/use-cases/organizations/list-my-organizations'
import { ListOrganizationInvitations } from '@/application/platform/use-cases/organizations/list-organization-invitations'
import { RemoveMember } from '@/application/platform/use-cases/organizations/remove-member'
import { RenameOrganization } from '@/application/platform/use-cases/organizations/rename-organization'
import { RevokeInvitation } from '@/application/platform/use-cases/organizations/revoke-invitation'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import { verifiedInvitationEmail } from '@/application/platform/use-cases/organizations/verified-invitation-email'
import { normalizeInvitationEmail } from '@/domain/platform/organizations/invitation'
import { AUDIT_ACTIONS } from '@/domain/platform/audit/audit-action'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDefinition,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteContext,
  type RouteHandler,
  type RouteResult,
} from '@/infrastructure/http/route'

export type OrganizationApiRouteId =
  'B1' | 'B2' | 'B3' | 'B4' | 'B5' | 'B6' | 'B7' | 'B8' | 'B9' | 'B10' | 'B11' | 'B12' | 'C1' | 'C2'

export interface OrganizationApiDependencies extends MutationRouteDependencies<IdentityTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  readonly identityProvider: IdentityProvider
  readonly ids: IdGenerator
  readonly platformAdminEmails: readonly string[]
}

type AuthenticatedActor = Extract<Actor, { kind: 'user' | 'registration_required' }>

const organizationRole = z.enum(['viewer', 'editor', 'budget_approver', 'admin'])
const empty = z.strictObject({})

/** B1~B12와 C1~C2의 경로는 이 조립 함수에서만 포트와 유스케이스를 연결한다. */
export function createOrganizationApiRoutes(
  dependencies: OrganizationApiDependencies,
): Readonly<Record<OrganizationApiRouteId, RouteHandler>> {
  const unitOfWork = dependencies.unitOfWork
  const getOrganizations = new ListMyOrganizations(unitOfWork)
  const renameOrganization = new RenameOrganization(unitOfWork)
  const listMembers = new ListMembers(unitOfWork)
  const changeRoles = new ChangeMemberRoles(unitOfWork)
  const removeMember = new RemoveMember(unitOfWork)
  const listInvitations = new ListOrganizationInvitations(unitOfWork)
  const createInvitation = new CreateInvitation({ unitOfWork, ids: dependencies.ids })
  const revokeInvitation = new RevokeInvitation(unitOfWork)
  const listMyInvitations = new ListMyInvitations(unitOfWork)
  const acceptInvitation = new AcceptInvitation({
    unitOfWork,
    identityProvider: dependencies.identityProvider,
  })
  const declineInvitation = new DeclineInvitation({
    unitOfWork,
    identityProvider: dependencies.identityProvider,
  })
  const listAudit = new ListAuditEvents(unitOfWork)
  const getMe = new GetCurrentUser(unitOfWork)
  const ensureMe = new EnsureCurrentUser({
    unitOfWork,
    identityProvider: dependencies.identityProvider,
    ids: dependencies.ids,
    platformAdminEmails: dependencies.platformAdminEmails,
  })

  const get = (
    route: string,
    handle: (context: RequestContext, routeContext: RouteContext) => Promise<RouteResult>,
    allowRegistration = false,
  ): RouteHandler =>
    defineRoute(
      {
        method: 'GET',
        route,
        requires: ['database', 'auth'],
        handle: async (routeContext) => {
          const actor = await authenticatedActor(dependencies, allowRegistration)
          if (actor.kind === 'user') routeContext.annotate({ actorId: actor.userId })
          return handle(
            {
              actor,
              requestId: routeContext.requestId,
              now: dependencies.requestNow?.() ?? new Date(),
            },
            routeContext,
          )
        },
      },
      dependencies,
    )

  const mutate = <TBody>(definition: MutationRouteDefinition<TBody, IdentityTransactionalPorts>) =>
    defineMutationRoute<TBody, IdentityTransactionalPorts>(
      {
        ...definition,
        authorizeReplay: async (ctx) => {
          await clerkUserId(unitOfWork, ctx.actor, ctx.transaction)
          return definition.authorizeReplay(ctx)
        },
      },
      dependencies,
    )

  const invitationReplay = async (
    ctx: MutationContext<unknown, IdentityTransactionalPorts>,
    accepted: boolean,
  ) => {
    const stored = await requiredInvitation(
      unitOfWork,
      requiredParam(ctx.params, 'invitationId'),
      ctx.transaction,
    )
    const email = await verifiedInvitationEmail(
      dependencies.identityProvider,
      unitOfWork,
      ctx,
      await clerkUserId(unitOfWork, ctx.actor, ctx.transaction),
      ctx.transaction,
    )
    if (!email || stored.email !== normalizeInvitationEmail(email))
      throw new PlatformError('INVITATION_EMAIL_MISMATCH')
    if (accepted && stored.status === 'accepted')
      await requireOrganization(txOf(ctx), ctx, stored.organizationId, 'membership.leave')
  }

  const routes: Record<OrganizationApiRouteId, RouteHandler> = {
    B1: get('/api/organizations', async (context) => ({
      status: 200,
      body: { items: await getOrganizations.execute(context) },
    })),
    B2: mutate({
      method: 'PATCH',
      route: '/api/organizations/:organizationId',
      schema: z.strictObject({ name: z.string() }),
      authorizeReplay: (ctx) =>
        requireOrganization(
          txOf(ctx),
          ctx,
          requiredParam(ctx.params, 'organizationId'),
          'organization.rename',
        ),
      handle: async (ctx) => ({
        status: 200,
        body: await renameOrganization.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'organizationId'),
          ctx.body.name,
          ctx.transaction,
        ),
      }),
    }),
    B3: get('/api/organizations/:organizationId/members', async (context, ctx) => {
      const members = await listMembers.execute(
        context,
        requiredParam(ctx.params, 'organizationId'),
      )
      return {
        status: 200,
        body: ascendingPage(members, urlOf(ctx).searchParams, (member) => [
          member.joinedAt,
          member.user.id,
        ]),
      }
    }),
    B4: mutate({
      method: 'PATCH',
      route: '/api/organizations/:organizationId/members/:userId',
      schema: z.strictObject({ roles: z.array(organizationRole).min(1) }),
      authorizeReplay: (ctx) =>
        requireOrganization(
          txOf(ctx),
          ctx,
          requiredParam(ctx.params, 'organizationId'),
          'membership.change_roles',
        ),
      handle: async (ctx) => ({
        status: 200,
        body: await changeRoles.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'organizationId'),
          requiredParam(ctx.params, 'userId'),
          ctx.body.roles,
          ctx.transaction,
        ),
      }),
    }),
    B5: mutate({
      method: 'DELETE',
      route: '/api/organizations/:organizationId/members/:userId',
      schema: empty,
      authorizeReplay: (ctx) =>
        requireOrganization(
          txOf(ctx),
          ctx,
          requiredParam(ctx.params, 'organizationId'),
          'membership.remove',
        ),
      handle: async (ctx) => ({
        status: 200,
        body: await removeMember.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'organizationId'),
          requiredParam(ctx.params, 'userId'),
          ctx.transaction,
        ),
      }),
    }),
    B6: get('/api/organizations/:organizationId/invitations', async (context, ctx) => {
      const status = invitationStatus(urlOf(ctx).searchParams.get('status'))
      const invitations = await listInvitations.execute(
        context,
        requiredParam(ctx.params, 'organizationId'),
        status,
      )
      return {
        status: 200,
        body: ascendingPage(invitations, urlOf(ctx).searchParams, (invitation) => [
          invitation.createdAt,
          invitation.id,
        ]),
      }
    }),
    B7: mutate({
      method: 'POST',
      route: '/api/organizations/:organizationId/invitations',
      schema: z.strictObject({
        email: z.string().trim().email(),
        roles: z.array(organizationRole).min(1),
      }),
      authorizeReplay: (ctx) =>
        requireOrganization(
          txOf(ctx),
          ctx,
          requiredParam(ctx.params, 'organizationId'),
          'invitation.create',
        ),
      handle: async (ctx) => ({
        status: 201,
        body: await createInvitation.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'organizationId'),
          ctx.body.email,
          ctx.body.roles,
          ctx.transaction,
        ),
      }),
    }),
    B8: mutate({
      method: 'POST',
      route: '/api/invitations/:invitationId/revoke',
      schema: empty,
      authorizeReplay: async (ctx) => {
        const stored = await requiredInvitation(
          unitOfWork,
          requiredParam(ctx.params, 'invitationId'),
          ctx.transaction,
        )
        await requireOrganization(txOf(ctx), ctx, stored.organizationId, 'invitation.revoke')
      },
      handle: async (ctx) => {
        const invitationId = requiredParam(ctx.params, 'invitationId')
        const invitation = await requiredInvitation(unitOfWork, invitationId, ctx.transaction)
        return {
          status: 200,
          body: await revokeInvitation.execute(
            requestContext(ctx),
            invitation.organizationId,
            invitationId,
            ctx.transaction,
          ),
        }
      },
    }),
    B9: get('/api/me/invitations', async (context) => ({
      status: 200,
      body: { items: await listMyInvitations.execute(context) },
    })),
    B10: mutate({
      method: 'POST',
      route: '/api/invitations/:invitationId/accept',
      schema: empty,
      authorizeReplay: (ctx) => invitationReplay(ctx, true),
      handle: async (ctx) => ({
        status: 200,
        body: await acceptInvitation.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'invitationId'),
          await clerkUserId(unitOfWork, ctx.actor, ctx.transaction),
          ctx.transaction,
        ),
      }),
    }),
    B11: mutate({
      method: 'POST',
      route: '/api/invitations/:invitationId/decline',
      schema: empty,
      authorizeReplay: (ctx) => invitationReplay(ctx, false),
      handle: async (ctx) => ({
        status: 200,
        body: await declineInvitation.execute(
          requestContext(ctx),
          requiredParam(ctx.params, 'invitationId'),
          await clerkUserId(unitOfWork, ctx.actor, ctx.transaction),
          ctx.transaction,
        ),
      }),
    }),
    B12: get('/api/organizations/:organizationId/audit-events', async (context, ctx) => {
      const organizationId = requiredParam(ctx.params, 'organizationId')
      const search = urlOf(ctx).searchParams
      const limit = readLimit(search)
      const group = search.get('action')
      const actions = auditGroup(group)
      const cursor = decodeAuditCursor(search.get('cursor'))
      const from = readDate(search.get('from'))
      const to = readDate(search.get('to'))
      const actorUserId = search.get('actorUserId') ?? undefined
      if (actorUserId !== undefined && !UUID.test(actorUserId)) {
        throw new PlatformError('VALIDATION_FAILED')
      }
      const query = {
        limit,
        ...(group === null ? {} : { group: group as ActivityGroup }),
        ...(actions === undefined ? {} : { actions }),
        ...(cursor === null ? {} : { cursor }),
        ...(from === null ? {} : { from }),
        ...(to === null ? {} : { to }),
        ...(actorUserId === undefined ? {} : { actorUserId }),
      }
      const items = await listAudit.execute(context, organizationId, query)
      const last = items.at(-1)
      const hasMore =
        last !== undefined &&
        items.length === limit &&
        (
          await listAudit.execute(context, organizationId, {
            ...query,
            limit: 1,
            cursor: activityCursor(last),
          })
        ).length > 0
      return {
        status: 200,
        body: {
          items,
          nextCursor:
            hasMore && last !== undefined
              ? encodeCursor([last.occurredAt, `${last.origin}:${last.id}`])
              : null,
        },
      }
    }),
    C1: get(
      '/api/me',
      async (context) => ({
        status: 200,
        body: await getMe.execute(context, await clerkUserId(unitOfWork, context.actor)),
      }),
      true,
    ),
    C2: mutate({
      method: 'POST',
      route: '/api/me',
      schema: empty,
      idempotencyExempt: true,
      allowRegistration: true,
      authorizeReplay: async () => undefined,
      handle: async (ctx) => {
        const result = await ensureMe.execute(
          requestContext(ctx),
          await clerkUserId(unitOfWork, ctx.actor),
        )
        return { status: 200, body: { ...result.me, created: result.created } }
      },
    }),
  }
  return Object.freeze(routes)
}

function txOf(
  ctx: MutationContext<unknown, IdentityTransactionalPorts>,
): IdentityTransactionalPorts {
  if (!ctx.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}

function requestContext(context: {
  readonly actor: Actor
  readonly requestId: string
  readonly now: Date
}): RequestContext {
  return { actor: context.actor, requestId: context.requestId, now: context.now }
}

async function authenticatedActor(
  dependencies: OrganizationApiDependencies,
  allowRegistration: boolean,
): Promise<AuthenticatedActor> {
  const actor = await dependencies.currentActor.current()
  if (actor.kind === 'anonymous' || actor.kind === 'system')
    throw new PlatformError('UNAUTHENTICATED')
  if (actor.kind === 'registration_required' && !allowRegistration)
    throw new PlatformError('ACCOUNT_NOT_READY')
  return actor
}

async function clerkUserId(
  unitOfWork: UnitOfWork<IdentityTransactionalPorts>,
  actor: Actor,
  transaction?: IdentityTransactionalPorts | null,
): Promise<string> {
  if (actor.kind === 'anonymous' || actor.kind === 'system') {
    throw new PlatformError('UNAUTHENTICATED')
  }
  if (actor.kind === 'registration_required') return actor.clerkUserId
  const user =
    transaction === null || transaction === undefined
      ? await unitOfWork.run((tx) => tx.users.findById(actor.userId))
      : await transaction.users.findById(actor.userId)
  if (user === null || user.deletedAt !== null) throw new PlatformError('UNAUTHENTICATED')
  return user.clerkUserId
}

async function requiredInvitation(
  unitOfWork: UnitOfWork<IdentityTransactionalPorts>,
  id: string,
  transaction?: IdentityTransactionalPorts | null,
) {
  const invitation =
    transaction === null || transaction === undefined
      ? await unitOfWork.run((tx) => tx.invitations.findById(id))
      : await transaction.invitations.findById(id)
  if (invitation === null) throw new PlatformError('NOT_FOUND')
  return invitation
}

function requiredParam(params: RouteContext['params'], name: string): string {
  const value = params[name]
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new PlatformError('MALFORMED_REQUEST')
  }
  return value
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function urlOf(context: RouteContext): URL {
  return new URL(context.request.url)
}

function readLimit(search: URLSearchParams): number {
  const value = search.get('limit')
  if (value === null) return 50
  if (!/^\d+$/.test(value)) throw new PlatformError('VALIDATION_FAILED')
  const limit = Number(value)
  if (limit < 1 || limit > 100) throw new PlatformError('VALIDATION_FAILED')
  return limit
}

function invitationStatus(value: string | null): 'pending' | 'expired' | 'all' {
  if (value === null || value === 'pending') return 'pending'
  if (value === 'expired' || value === 'all') return value
  throw new PlatformError('VALIDATION_FAILED')
}

function encodeCursor(parts: readonly [string, string]): string {
  return Buffer.from(JSON.stringify(parts)).toString('base64url')
}

function decodeCursor(value: string | null): readonly [string, string] | null {
  if (value === null) return null
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      parsed.every((item) => typeof item === 'string')
    ) {
      return parsed as unknown as readonly [string, string]
    }
  } catch {
    /* 잘못된 커서는 같은 공개 오류로 반환한다. */
  }
  throw new PlatformError('VALIDATION_FAILED')
}

function ascendingPage<T>(
  items: readonly T[],
  search: URLSearchParams,
  key: (item: T) => readonly [string, string],
) {
  const limit = readLimit(search)
  const cursor = decodeCursor(search.get('cursor'))
  const filtered =
    cursor === null
      ? items
      : items.filter((item) => {
          const current = key(item)
          return current[0] > cursor[0] || (current[0] === cursor[0] && current[1] > cursor[1])
        })
  const page = filtered.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page,
    nextCursor: filtered.length > limit && last !== undefined ? encodeCursor(key(last)) : null,
  }
}

function decodeAuditCursor(value: string | null): NonNullable<AuditListQuery['cursor']> | null {
  const parts = decodeCursor(value)
  if (parts === null) return null
  const matched = /^(audit|revision|calculation):(.+)$/.exec(parts[1])
  const origin = matched?.[1] ?? 'audit'
  const resourceId = matched?.[2] ?? parts[1]
  const occurredAt = new Date(parts[0])
  const normalizedTime = parts[0].replace(/\.(\d{3})\d{3}Z$/, '.$1Z')
  if (
    Number.isNaN(occurredAt.getTime()) ||
    occurredAt.toISOString() !== normalizedTime ||
    (origin === 'audit' ? !/^[1-9]\d{0,18}$/.test(resourceId) : !UUID.test(resourceId))
  )
    throw new PlatformError('VALIDATION_FAILED')
  return {
    occurredAt,
    id: origin === 'audit' ? Number(resourceId) : 0,
    origin: origin as AuditEventView['origin'],
    resourceId,
    exactOccurredAt: parts[0],
  }
}

function activityCursor(event: AuditEventView): NonNullable<AuditListQuery['cursor']> {
  return {
    occurredAt: new Date(event.occurredAt),
    id: event.origin === 'audit' ? Number(event.id) : 0,
    origin: event.origin,
    resourceId: event.id,
    exactOccurredAt: event.occurredAt,
  }
}

function readDate(value: string | null): Date | null {
  if (value === null) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime()) || date.toISOString() !== value)
    throw new PlatformError('VALIDATION_FAILED')
  return date
}

function auditGroup(value: string | null) {
  if (value === null) return undefined
  const prefixes: Readonly<Record<string, readonly string[]>> = {
    organization: ['organization.', 'invitation.'],
    membership: ['membership.'],
    project: ['project.'],
    scenario: ['scenario.', 'scenarios.'],
    calculation: [],
    budget: ['budget_baseline.'],
    sharing: ['public_link.'],
    system: ['platform_role.', 'user.', 'reference_release.'],
  }
  const selected = prefixes[value]
  if (selected === undefined) throw new PlatformError('VALIDATION_FAILED')
  return AUDIT_ACTIONS.filter((action) => selected.some((prefix) => action.startsWith(prefix)))
}
