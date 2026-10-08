import 'server-only'
import { z } from 'zod'
import {
  ReviseCustomerReviewMaterials,
  EvaluateCustomerReviewMaterials,
} from '@/application/enterprise/use-cases/revise-customer-review-materials'
import type { CustomerReviewMaterialDependencies } from '@/application/enterprise/use-cases/revise-customer-review-materials'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseUuidSchema,
  enterprisePeriodSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface CustomerReviewMaterialApiDependencies
  extends MutationRouteDependencies, CustomerReviewMaterialDependencies {
  readonly customerReviewWriterEnabled: boolean
}
const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase()),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const reviseBody = z.strictObject({
  serviceId: uuid,
  period: enterprisePeriodSchema,
  expectedRevisionId: uuid.nullable(),
  expectedGeneration: z.number().int().nonnegative(),
  changes: z
    .array(
      z.strictObject({
        requirementKey: z.string().min(1).max(200),
        references: z
          .array(
            z.strictObject({
              kind: z.enum([
                'tca_ledger',
                'measurement_dataset',
                'commercial_contract',
                'revenue_dataset',
              ]),
              revisionId: uuid,
              payloadHash: hash,
            }),
          )
          .max(16),
      }),
    )
    .min(1)
    .max(64),
})
const evaluateBody = z.strictObject({
  materialRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
  evaluationKind: z.enum(['tca', 'economic']),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createCustomerReviewMaterialRoutes(d: CustomerReviewMaterialApiDependencies) {
  const revise = new ReviseCustomerReviewMaterials(d),
    evaluate = new EvaluateCustomerReviewMaterials(d),
    base = '/api/organizations/:organizationId/enterprise/customer-reviews/:reviewId',
    headers = { 'cache-control': 'private, no-store' },
    scope = (params: RouteParams) => ({
      organizationId: id(params, 'organizationId'),
      dataMode: 'customer' as const,
    }),
    logical = (key: string | null) => {
      const parsed = uuid.safeParse(key)
      if (!parsed.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
      return parsed.data
    }
  const context = async (requestId: string) => ({
    actor: await d.currentActor.current(),
    requestId,
    now: d.requestNow?.() ?? new Date(),
  })
  const q = (request: Request) => {
    const p = new URL(request.url).searchParams
    if (
      new Set(p.keys()).size !== [...p.keys()].length ||
      !z.strictObject({ dataMode: z.literal('customer') }).safeParse(Object.fromEntries(p)).success
    )
      throw new PlatformError('MALFORMED_REQUEST')
  }
  return {
    materialRevise: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/material-revisions',
        schema: reviseBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          if (!d.customerReviewWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          const v = await revise.execute(c, {
            ...c.body,
            scope: scope(c.params),
            reviewId: id(c.params, 'reviewId'),
            logicalCommandId: logical(c.idempotencyKey),
          })
          return {
            status: 201,
            body: await revise.authorizeResponse(c, scope(c.params), v.reviewId, v.id),
            headers,
          }
        },
      },
      d,
    ),
    materialRead: defineRoute(
      {
        method: 'GET',
        route: base + '/material-revisions/:revisionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          q(c.request)
          return {
            status: 200,
            body: await revise.read(
              await context(c.requestId),
              scope(c.params),
              id(c.params, 'reviewId'),
              id(c.params, 'revisionId'),
            ),
            headers,
          }
        },
      },
      d,
    ),
    evaluationCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/evaluations',
        schema: evaluateBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          if (!d.customerReviewWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          const v = await evaluate.execute(c, {
            ...c.body,
            scope: scope(c.params),
            reviewId: id(c.params, 'reviewId'),
            logicalCommandId: logical(c.idempotencyKey),
          })
          return {
            status: 201,
            body: await evaluate.authorizeResponse(c, scope(c.params), v.reviewId, v.id),
            headers,
          }
        },
      },
      d,
    ),
    evaluationRead: defineRoute(
      {
        method: 'GET',
        route: base + '/evaluations/:evaluationLinkId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          q(c.request)
          return {
            status: 200,
            body: await evaluate.read(
              await context(c.requestId),
              scope(c.params),
              id(c.params, 'reviewId'),
              id(c.params, 'evaluationLinkId'),
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
