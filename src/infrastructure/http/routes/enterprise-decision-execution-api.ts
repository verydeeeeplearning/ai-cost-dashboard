import 'server-only'
import { z } from 'zod'
import { ManageDecisionExecution } from '@/application/enterprise/use-cases/manage-decision-execution'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { EXECUTION_OUTCOMES } from '@/domain/enterprise/decision-execution-plan'
import { WORKFLOW_STATES } from '@/domain/enterprise/decision-workflow'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase()),
  mode = z.enum(['demo', 'customer']),
  text = z.string().trim().min(1).max(2000)
const head = {
  dataMode: mode,
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
}
const createSchema = z.strictObject({
  dataMode: mode,
  decisionRecordId: uuid,
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  fields: z.strictObject({
    ownerRole: z.enum(['editor', 'admin']),
    assigneeUserId: uuid.nullable(),
    plannedStart: z.iso.datetime({ offset: true }),
    plannedEnd: z.iso.datetime({ offset: true }),
    targetDescription: text,
    successCriteria: z.array(text).min(1).max(32),
    rollbackCriteria: z.array(text).min(1).max(32),
  }),
})
const transitionSchema = z.strictObject({ ...head, state: z.enum(WORKFLOW_STATES.execution_plan) })
const observationSchema = z.strictObject({
  ...head,
  observation: z.strictObject({
    occurredAt: z.iso.datetime({ offset: true }),
    outcome: z.enum(EXECUTION_OUTCOMES),
    description: text,
    correctsObservationRevisionId: uuid.nullable(),
  }),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createDecisionExecutionRoutes(
  d: ObservationDependencies &
    EnterpriseDecisionApiDependencies &
    MutationRouteDependencies<ObservationTransactionalPorts>,
) {
  const service = new ManageDecisionExecution({ ...d, decisions: new EnterpriseDecisions(d) }),
    base = '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/execution-plans'
  const target = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode },
    caseId: id(params, 'caseId'),
  })
  const ref = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    ...target(params, dataMode),
    planId: id(params, 'planId'),
  })
  const headers = { 'Cache-Control': 'private, no-store' }
  const read = (list: boolean) =>
    defineRoute(
      {
        method: 'GET',
        route: base + (list ? '' : '/:planId'),
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const context = {
            actor: await d.currentActor.current(),
            requestId: c.requestId,
            now: d.requestNow?.() ?? new Date(),
          }
          return {
            status: 200,
            headers,
            body: list
              ? await service.list(context, target(c.params, parsed.data.dataMode))
              : await service.read(context, ref(c.params, parsed.data.dataMode)),
          }
        },
      },
      d,
    )
  return {
    list: read(true),
    read: read(false),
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
            headers,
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
        route: base + '/:planId/transitions',
        schema: transitionSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(c, ref(c.params, c.body.dataMode), c.transaction)
        },
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 200,
            headers,
            body: await service.transition(
              c,
              { ...ref(c.params, dataMode), ...input },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    recordObservation: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:planId/observations',
        schema: observationSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(c, ref(c.params, c.body.dataMode), c.transaction)
        },
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 201,
            headers,
            body: await service.recordObservation(
              c,
              { ...ref(c.params, dataMode), ...input },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
