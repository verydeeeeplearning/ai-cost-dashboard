import 'server-only'
import { z } from 'zod'
import { ManageDecisionReview } from '@/application/enterprise/use-cases/manage-decision-review'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase()),
  mode = z.enum(['demo', 'customer']),
  reason = z.string().trim().min(1).max(2000)
const previous = z.strictObject({
  requestId: uuid,
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
})
const legacyCreateSchema = z.strictObject({
  dataMode: mode,
  evaluationRunId: uuid,
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  ownerRole: z.enum(['editor', 'admin']),
  assigneeUserId: uuid.nullable(),
  reason,
  initialState: z.enum(['draft', 'submitted']).default('draft'),
  supersedes: previous.nullable().default(null),
})
const legacyTransitionSchema = z.strictObject({
  dataMode: mode,
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
  state: z.enum(['submitted', 'changes_requested', 'reviewed', 'rejected', 'withdrawn']),
  reason,
  supersededRequestExpectedHead: z
    .strictObject({ revisionId: uuid, generation: z.number().int().positive() })
    .nullable()
    .default(null),
})
const legacyReadSchema = z.strictObject({ dataMode: mode }),
  legacyListSchema = legacyReadSchema.extend({ evaluationRunId: uuid.optional() })
const legacyAssignmentSchema = z.strictObject({
  dataMode: mode,
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
  ownerRole: z.enum(['editor', 'admin']),
  assigneeUserId: uuid.nullable(),
  reason,
})
const namespace = { contractVersion: z.literal('token-supply-chain/1') }
const createSchema = z.union([legacyCreateSchema, legacyCreateSchema.extend(namespace)])
const transitionSchema = z.union([legacyTransitionSchema, legacyTransitionSchema.extend(namespace)])
const assignmentSchema = z.union([legacyAssignmentSchema, legacyAssignmentSchema.extend(namespace)])
const readSchema = z.union([legacyReadSchema, legacyReadSchema.extend(namespace)])
const listSchema = z.union([legacyListSchema, legacyListSchema.extend(namespace)])
const version = (body: object) =>
  'contractVersion' in body && body.contractVersion === 'token-supply-chain/1'
    ? { contractVersion: 'token-supply-chain/1' as const }
    : {}
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
function query<T>(request: Request, schema: z.ZodType<T>) {
  const params = new URL(request.url).searchParams
  for (const key of params.keys())
    if (params.getAll(key).length !== 1) throw new PlatformError('MALFORMED_REQUEST')
  const parsed = schema.safeParse(Object.fromEntries(params))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createDecisionReviewRoutes(
  d: ObservationDependencies &
    EnterpriseDecisionApiDependencies &
    MutationRouteDependencies<ObservationTransactionalPorts>,
) {
  const service = new ManageDecisionReview({ ...d, decisions: new EnterpriseDecisions(d) }),
    base = '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/review-requests'
  const target = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode },
    caseId: id(params, 'caseId'),
  })
  const context = async (requestId: string) => ({
    actor: await d.currentActor.current(),
    requestId,
    now: d.requestNow?.() ?? new Date(),
  })
  return {
    assign: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:requestId/assignments',
        schema: assignmentSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            c,
            {
              ...target(c.params, c.body.dataMode),
              ...version(c.body),
              requestId: id(c.params, 'requestId'),
            },
            c.transaction,
          )
          if (c.body.assigneeUserId)
            await c.transaction.workItems!.requireActiveAssignee(
              target(c.params, c.body.dataMode).scope,
              c.body.assigneeUserId,
              c.body.ownerRole,
            )
        },
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await service.assign(
              c,
              { ...target(c.params, dataMode), requestId: id(c.params, 'requestId'), ...input },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    list: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const { dataMode, ...input } = query(c.request, listSchema)
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await service.list(await context(c.requestId), {
              ...target(c.params, dataMode),
              ...input,
            }),
          }
        },
      },
      d,
    ),
    read: defineRoute(
      {
        method: 'GET',
        route: base + '/:requestId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const { dataMode, ...input } = query(c.request, readSchema)
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await service.read(await context(c.requestId), {
              ...target(c.params, dataMode),
              ...input,
              requestId: id(c.params, 'requestId'),
            }),
          }
        },
      },
      d,
    ),
    create: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: createSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...input } = c.body
          await service.authorizeCreateReplay(
            c,
            { ...target(c.params, dataMode), ...input },
            c.transaction,
          )
        },
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 201,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await service.create(
              c,
              { ...target(c.params, dataMode), ...input },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    transition: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:requestId/transitions',
        schema: transitionSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            c,
            {
              ...target(c.params, c.body.dataMode),
              requestId: id(c.params, 'requestId'),
              state: c.body.state,
              ...version(c.body),
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await service.transition(
              c,
              { ...target(c.params, dataMode), requestId: id(c.params, 'requestId'), ...input },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
