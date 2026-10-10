import 'server-only'
import { z } from 'zod'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import { DecisionFeedSyncRuns } from '@/application/enterprise/use-cases/decision-feed-sync-runs'
import type { DecisionFeedSyncRunner } from '@/application/enterprise/ports/decision-feed-sync-runs'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import type { DecisionFeedSyncRun } from '@/domain/enterprise/decision-feed-sync-run'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface DecisionFeedSyncApiDependencies extends MutationRouteDependencies<EnterpriseTransactionalPorts> {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly runner: DecisionFeedSyncRunner
  readonly writerEnabled: boolean
}
const uuid = z.uuid().transform((value) => value.toLowerCase())
const querySchema = z.strictObject({ dataMode: z.literal('demo') })
const time = z
  .string()
  .refine((value) => {
    try {
      assertEnterpriseTimestamp(value, 'time')
      return true
    } catch {
      return false
    }
  })
  .transform((value) => new Date(value).toISOString())
const body = querySchema.extend({ through: time, retryFailed: z.boolean().default(false) })
const id = (params: RouteParams, key: string) => {
  const result = uuid.safeParse(params[key])
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
function query(request: Request) {
  const search = new URL(request.url).searchParams
  if (
    new Set(search.keys()).size !== [...search.keys()].length ||
    !querySchema.safeParse(Object.fromEntries(search)).success
  )
    throw new PlatformError('MALFORMED_REQUEST')
}
function runView(run: DecisionFeedSyncRun) {
  const {
    id,
    organizationId,
    dataMode,
    commandId,
    requestedBy,
    through,
    retryFailed,
    generatorVersion,
    policyVersion,
    createdAt,
    updatedAt,
    state,
    attempt,
    leaseGeneration,
    leaseUntil,
    finishedAt,
    outcome,
    receiptIds,
    errorCode,
  } = run
  return {
    id,
    organizationId,
    dataMode,
    commandId,
    requestedBy,
    through,
    retryFailed,
    generatorVersion,
    policyVersion,
    createdAt,
    updatedAt,
    state,
    attempt,
    leaseGeneration,
    leaseUntil,
    finishedAt,
    outcome,
    receiptIds,
    errorCode,
    syntheticDependency: true,
  }
}

export function createDecisionFeedSyncRoutes(d: DecisionFeedSyncApiDependencies) {
  const runs = new DecisionFeedSyncRuns(d),
    base = '/api/organizations/:organizationId/enterprise/fact-feeds'
  const scope = (params: RouteParams) => ({
    organizationId: id(params, 'organizationId'),
    dataMode: 'demo' as const,
  })
  const headers = { 'Cache-Control': 'private, no-store' }
  const context = async (requestId: string) => ({
    actor: await d.currentActor.current(),
    requestId,
    now: d.requestNow?.() ?? new Date(),
  })
  const writer = () => {
    if (!d.writerEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  return {
    syncTick: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/sync-runs/tick',
        schema: querySchema,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          writer()
          const result = await runs.tick(c, scope(c.params))
          return {
            status: result.run?.state === 'running' || result.run?.state === 'queued' ? 202 : 200,
            body: {
              ...result,
              run: result.run ? runView(result.run) : null,
              syntheticDependency: true,
            },
            headers,
          }
        },
      },
      d,
    ),
    syncCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/sync-runs',
        schema: body,
        // 실행 요청 자체의 command key와 lease로 멱등 처리하며 수집은 DB transaction 밖에서 수행합니다.
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          writer()
          const key = uuid.safeParse(c.idempotencyKey)
          if (!key.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const created = await runs.create(c, {
            scope: scope(c.params),
            commandId: key.data,
            through: c.body.through,
            retryFailed: c.body.retryFailed,
          })
          const run = await runs.execute(c, scope(c.params), created.run.id)
          return {
            status:
              run.state === 'running' || run.state === 'queued'
                ? 202
                : created.replayed
                  ? 200
                  : 201,
            body: runView(run),
            headers,
          }
        },
      },
      d,
    ),
    syncResume: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/sync-runs/:runId/resume',
        schema: querySchema,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          writer()
          const run = await runs.execute(c, scope(c.params), id(c.params, 'runId'), true)
          return {
            status: run.state === 'running' || run.state === 'queued' ? 202 : 200,
            body: runView(run),
            headers,
          }
        },
      },
      d,
    ),
    syncRead: defineRoute(
      {
        method: 'GET',
        route: base + '/sync-runs/:runId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          query(c.request)
          return {
            status: 200,
            body: runView(
              await runs.read(await context(c.requestId), scope(c.params), id(c.params, 'runId')),
            ),
            headers,
          }
        },
      },
      d,
    ),
    feedsRead: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (c) => {
          query(c.request)
          return {
            status: 200,
            body: await runs.feeds(await context(c.requestId), scope(c.params)),
            headers,
          }
        },
      },
      d,
    ),
  }
}
