import 'server-only'
import { z } from 'zod'
import {
  SupportChargeCommands,
  type SupportChargeDependencies,
} from '@/application/tca/support-charge-commands'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseSupportChargePolicy } from '@/infrastructure/persistence/support-charge-policy-schema'
import {
  enterpriseUuidSchema as uuid,
  enterpriseDataModeSchema as mode,
  enterpriseEvidenceRefSchema as evidence,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface EnterpriseSupportChargeApiDependencies
  extends SupportChargeDependencies, MutationRouteDependencies<EnterpriseTransactionalPorts> {}
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const fields = z.strictObject({
  boundaryRevisionId: uuid,
  name: z.string().min(1).max(200),
  policy: z.unknown().transform((value, context) => {
    try {
      return parseSupportChargePolicy(value)
    } catch {
      context.addIssue({ code: 'custom', message: 'A typed support policy is required.' })
      return z.NEVER
    }
  }),
  evidence: z.array(evidence).max(1000),
  assumptions: z.array(z.string().min(1).max(2000)).max(1000),
})
const createPolicy = fields.extend({ dataMode: mode })
const revisePolicy = createPolicy.extend({
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
})
const selection = z.strictObject({
  dataMode: mode,
  ledgerRevisionId: uuid,
  expectedLedgerGeneration: z.number().int().positive(),
  policyRevisionId: uuid,
  baseLineRevisionIds: z.array(uuid).max(10000),
  cashDate: z.iso.datetime({ offset: true }).nullable(),
})
function id(params: RouteParams, key: string) {
  const value = uuid.safeParse(params[key])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data.toLowerCase()
}
function query(request: Request, policy: boolean) {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = (
    policy
      ? z.strictObject({ dataMode: mode, revisionId: uuid.optional() })
      : z.strictObject({ dataMode: mode })
  ).safeParse(Object.fromEntries(params))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createEnterpriseSupportChargeRoutes(d: EnterpriseSupportChargeApiDependencies) {
  const commands = new SupportChargeCommands(d)
  const base = '/api/organizations/:organizationId/enterprise'
  const headers = { 'Cache-Control': 'private, no-store' }
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  return {
    supportPolicyCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/support-policies`,
        schema: createPolicy,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizePolicyReplay(
            c,
            scope(c.params, c.body.dataMode),
            c.body,
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers,
            body: await commands.savePolicy(
              c,
              {
                scope: scope(c.params, c.body.dataMode),
                fields: c.body,
                expectedRevisionId: null,
                expectedGeneration: 0,
              },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    supportPolicyRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/support-policies/:policyId/revisions`,
        schema: revisePolicy,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizePolicyReplay(
            c,
            scope(c.params, c.body.dataMode),
            c.body,
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers,
            body: await commands.savePolicy(
              c,
              {
                scope: scope(c.params, c.body.dataMode),
                fields: c.body,
                entityId: id(c.params, 'policyId'),
                expectedRevisionId: c.body.expectedRevisionId,
                expectedGeneration: c.body.expectedGeneration,
              },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    supportPolicyRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/support-policies/:policyId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request, true)
          return {
            status: 200,
            headers,
            body: await commands.readPolicy(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              scope(c.params, q.dataMode),
              id(c.params, 'policyId'),
              'revisionId' in q ? (q.revisionId as string | undefined) : undefined,
            ),
          }
        },
      },
      d,
    ),
    supportPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/support-charges/preview`,
        schema: selection,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => ({
          status: 200,
          headers,
          body: await commands.preview(c, { ...c.body, scope: scope(c.params, c.body.dataMode) }),
        }),
      },
      d,
    ),
    supportRecord: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/support-charges`,
        schema: selection.extend({ previewFingerprint: hash }),
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            c,
            { ...c.body, scope: scope(c.params, c.body.dataMode) },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers,
            body: await commands.save(
              c,
              { ...c.body, scope: scope(c.params, c.body.dataMode) },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    supportRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/support-charges/:calculationId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request, false)
          return {
            status: 200,
            headers,
            body: await commands.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              scope(c.params, q.dataMode),
              id(c.params, 'calculationId'),
            ),
          }
        },
      },
      d,
    ),
  }
}
