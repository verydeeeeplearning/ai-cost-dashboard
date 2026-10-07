import 'server-only'
import { z } from 'zod'
import { TcaEvaluations, type TcaEvaluationDependencies } from '@/application/tca/evaluations'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import {
  enterpriseUuidSchema as uuid,
  enterpriseDataModeSchema as mode,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface EnterpriseTcaApiDependencies
  extends TcaEvaluationDependencies, MutationRouteDependencies<EnterpriseTransactionalPorts> {}
const scenario = z.unknown().transform((value) => parseTcaScenarioInput(value))
const previewBody = z.strictObject({ scenario })
const freezeBody = previewBody.extend({ previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
const exportBody = z.strictObject({
  dataMode: mode,
  expectedFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  projection: z.enum(['full', 'restricted']),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
export function createEnterpriseTcaRoutes(dependencies: EnterpriseTcaApiDependencies) {
  const commands = new TcaEvaluations(dependencies)
  const base = '/api/organizations/:organizationId/enterprise/tca-evaluations'
  const headers = { 'Cache-Control': 'private, no-store' }
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const check = (params: RouteParams, value: ReturnType<typeof parseTcaScenarioInput>) => {
    if (value.tca.organizationId !== id(params, 'organizationId'))
      throw new PlatformError('NOT_FOUND')
    return value
  }
  return {
    tcaPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/preview`,
        schema: previewBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.preview(context, check(context.params, context.body.scenario)),
          headers,
        }),
      },
      dependencies,
    ),
    tcaFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: freezeBody,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            context,
            check(context.params, context.body.scenario),
            context.transaction,
          )
        },
        handle: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await commands.freeze(
              context,
              { ...context.body, scenario: check(context.params, context.body.scenario) },
              context.transaction,
            ),
            headers,
          }
        },
      },
      dependencies,
    ),
    tcaRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:runId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const params = new URL(context.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const query = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(params))
          if (!query.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await commands.read(
              {
                actor: await dependencies.currentActor.current(),
                requestId: context.requestId,
                now: dependencies.requestNow?.() ?? new Date(),
              },
              scope(context.params, query.data.dataMode),
              id(context.params, 'runId'),
            ),
            headers,
          }
        },
      },
      dependencies,
    ),
    tcaExport: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:runId/export`,
        schema: exportBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => {
          const result = await commands.exportCsv(
            context,
            scope(context.params, context.body.dataMode),
            { ...context.body, runId: id(context.params, 'runId') },
          )
          return {
            status: 200,
            body: null,
            content: result.content,
            headers: {
              ...headers,
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${result.filename}"`,
              'X-Content-Type-Options': 'nosniff',
            },
          }
        },
      },
      dependencies,
    ),
  }
}
