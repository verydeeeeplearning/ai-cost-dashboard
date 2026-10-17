import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type { createDecisionFollowupServices } from '@/infrastructure/enterprise/decision-followup-services'
import { decisionFollowupSelectionSchema } from '@/infrastructure/persistence/decision-followup-schema'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface DecisionFollowupApiDependencies extends MutationRouteDependencies<ObservationTransactionalPorts> {
  readonly unitOfWork: EnterpriseObservationUnitOfWork
  readonly services: ReturnType<typeof createDecisionFollowupServices>
}
const uuid = enterpriseUuidSchema.transform((x) => x.toLowerCase()),
  mode = z.enum(['demo', 'customer']),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const comparisonBody = decisionFollowupSelectionSchema.omit({
  organizationId: true,
  caseId: true,
  logicalCommandId: true,
})
const coverageBody = z.strictObject({ dataMode: mode, feedId: z.string().min(1).max(200) })
const attributionBody = z.strictObject({
  dataMode: mode,
  comparisonId: uuid,
  comparisonPayloadHash: hash,
  valueClaimRevisionId: uuid,
  valueClaimPayloadHash: hash,
  resolution: z.enum(['representative', 'excluded']),
})
const required = <T>(value: T | null | undefined): T => {
  if (value === undefined || value === null) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  return value
}
const param = (p: RouteParams, key: string) => {
  const result = uuid.safeParse(p[key])
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
const headers = { 'Cache-Control': 'private, no-store' }
export function createDecisionFollowupRoutes(d: DecisionFollowupApiDependencies) {
  const base = '/api/organizations/:organizationId/enterprise/decision-cases/:caseId'
  const target = (p: RouteParams, dataMode: 'demo' | 'customer') => ({
    scope: { organizationId: param(p, 'organizationId'), dataMode },
    caseId: param(p, 'caseId'),
  })
  return {
    createComparison: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/followup-comparisons',
        schema: comparisonBody,
        authorizeReplay: async (c) => {
          const t = target(c.params, c.body.dataMode)
          await d.services.comparisons.authorizeReplay(
            c,
            {
              ...c.body,
              ...t.scope,
              caseId: t.caseId,
              logicalCommandId: required(c.idempotencyKey),
            },
            required(c.transaction?.followupComparisons),
          )
        },
        handle: async (c) => {
          const t = target(c.params, c.body.dataMode)
          return {
            status: 201,
            headers,
            body: await d.services.comparisons.create(
              c,
              {
                ...c.body,
                ...t.scope,
                caseId: t.caseId,
                logicalCommandId: required(c.idempotencyKey),
              },
              required(c.transaction?.followupComparisons),
            ),
          }
        },
      },
      d,
    ),
    recordCoverage: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/application-coverages/from-feed',
        schema: coverageBody,
        authorizeReplay: async (c) => {
          await d.services.coverages.authorizeReplay(
            c,
            { ...target(c.params, c.body.dataMode), feedId: c.body.feedId },
            required(c.transaction?.applicationCoverages),
          )
        },
        handle: async (c) => ({
          status: 201,
          headers,
          body: await d.services.coverages.execute(
            c,
            { ...target(c.params, c.body.dataMode), feedId: c.body.feedId },
            required(c.transaction?.applicationCoverages),
          ),
        }),
      },
      d,
    ),
    createAttribution: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/value-attributions',
        schema: attributionBody,
        authorizeReplay: async (c) => {
          const { scope, caseId } = target(c.params, c.body.dataMode)
          await d.services.attributions.authorizeReplay(
            c,
            { ...c.body, ...scope, caseId, logicalCommandId: required(c.idempotencyKey) },
            required(c.transaction?.valueAttributions),
          )
        },
        handle: async (c) => {
          const { scope, caseId } = target(c.params, c.body.dataMode)
          return {
            status: 201,
            headers,
            body: await d.services.attributions.create(
              c,
              { ...c.body, ...scope, caseId, logicalCommandId: required(c.idempotencyKey) },
              required(c.transaction?.valueAttributions),
            ),
          }
        },
      },
      d,
    ),
    readComparison: defineRoute(
      {
        method: 'GET',
        route: base + '/followup-comparisons/:comparisonId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].some((key) => query.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(query))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            headers,
            body: await d.services.comparisons.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                ...target(c.params, parsed.data.dataMode),
                comparisonId: param(c.params, 'comparisonId'),
              },
            ),
          }
        },
      },
      d,
    ),
    readAttribution: defineRoute(
      {
        method: 'GET',
        route: base + '/value-attributions/:attributionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].some((key) => query.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(query))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            headers,
            body: await d.services.attributions.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                ...target(c.params, parsed.data.dataMode),
                attributionId: param(c.params, 'attributionId'),
              },
            ),
          }
        },
      },
      d,
    ),
  }
}
