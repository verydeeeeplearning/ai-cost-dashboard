import 'server-only'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute, defineMutationRoute, type MutationRouteDependencies } from '../route'
export function createDecisionWorkItemRoutes(
  d: ObservationDependencies & MutationRouteDependencies<ObservationTransactionalPorts>,
) {
  const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase())
  const service = new ManageDecisionWorkItems(d),
    base = '/api/organizations/:organizationId/enterprise/work-items'
  const id = (value: unknown) => {
    const v = uuid.safeParse(value)
    if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
    return v.data
  }
  const scope = (organizationId: unknown, dataMode: 'demo' | 'customer') => ({
    organizationId: id(organizationId),
    dataMode,
  })
  const mode = z.enum(['demo', 'customer'])
  const readQuery = z.strictObject({ dataMode: mode }),
    listQuery = readQuery.extend({
      filter: z.enum(['all', 'mine', 'unassigned', 'overdue']).default('all'),
      limit: z.coerce.number().int().min(1).max(50).default(25),
      cursor: z.string().min(1).max(4096).optional(),
    })
  const params = (request: Request) => {
    const p = new URL(request.url).searchParams
    for (const key of p.keys())
      if (p.getAll(key).length !== 1) throw new PlatformError('MALFORMED_REQUEST')
    return Object.fromEntries(p)
  }
  const command = z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('assign'),
      ownerRole: z.enum(['viewer', 'editor', 'budget_approver', 'admin', 'enterprise-review']),
      assigneeUserId: uuid.nullable(),
    }),
    z.strictObject({
      kind: z.literal('state'),
      state: z.enum(['open', 'in_progress', 'resolved', 'dismissed']),
    }),
    z.strictObject({ kind: z.literal('due'), dueAt: z.iso.datetime({ offset: true }).nullable() }),
    z.strictObject({ kind: z.literal('defer'), deferUntil: z.iso.datetime({ offset: true }) }),
  ])
  const body = z.strictObject({
    dataMode: mode,
    expectedRevisionId: uuid,
    expectedGeneration: z.number().int().positive(),
    reason: z.string().trim().min(1).max(2000),
    command,
  })
  const context = async (c: { requestId: string }) => ({
    actor: await d.currentActor.current(),
    requestId: c.requestId,
    now: d.requestNow?.() ?? new Date(),
  })
  return {
    list: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = listQuery.safeParse(params(c.request))
          if (!q.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await service.list(await context(c), {
              scope: scope(c.params.organizationId, q.data.dataMode),
              filter: q.data.filter,
              limit: q.data.limit,
              ...(q.data.cursor ? { cursor: q.data.cursor } : {}),
            }),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    read: defineRoute(
      {
        method: 'GET',
        route: `${base}/:workItemId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = readQuery.safeParse(params(c.request))
          if (!q.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await service.read(await context(c), {
              scope: scope(c.params.organizationId, q.data.dataMode),
              workItemId: id(c.params.workItemId),
            }),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    manage: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:workItemId/manage`,
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            c,
            {
              scope: scope(c.params.organizationId, c.body.dataMode),
              workItemId: id(c.params.workItemId),
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          const hash = await d.hasher.sha256Hex(
            canonicalJson({
              action: 'work-item-manage',
              organizationId: id(c.params.organizationId),
              workItemId: id(c.params.workItemId),
              actor:
                c.actor.kind === 'user'
                  ? c.actor.userId
                  : c.actor.kind === 'system'
                    ? c.actor.source
                    : 'anonymous',
              key: c.idempotencyKey!,
            }),
          )
          const commandId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`
          return {
            status: 200,
            body: await service.manage(
              c,
              {
                scope: scope(c.params.organizationId, c.body.dataMode),
                workItemId: id(c.params.workItemId),
                expectedRevisionId: c.body.expectedRevisionId,
                expectedGeneration: c.body.expectedGeneration,
                command: c.body.command,
                reason: c.body.reason,
                commandId,
              },
              c.transaction,
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
  }
}
