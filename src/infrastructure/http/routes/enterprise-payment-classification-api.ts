import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ManagePaymentClassification } from '@/application/enterprise/use-cases/manage-payment-classification'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { paymentClassificationLineSchema } from '@/infrastructure/persistence/payment-classification-schema'
import { defineRoute, defineMutationRoute, type RouteParams } from '../route'
const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase()),
  mode = z.enum(['demo', 'customer']),
  fingerprint = z.string().regex(/^[a-f0-9]{64}$/)
const createSchema = z.strictObject({
  dataMode: mode,
  evaluationRunId: uuid,
  evaluationFingerprint: fingerprint,
  parentClassificationId: uuid.nullable(),
  lines: z.array(paymentClassificationLineSchema).min(1).max(10000),
})
const listSchema = z.strictObject({ dataMode: mode, evaluationRunId: uuid, fingerprint })
const readSchema = z.strictObject({ dataMode: mode })
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createPaymentClassificationRoutes(
  d: EnterpriseDecisionApiDependencies & { requestNow?: () => Date },
) {
  const service = new ManagePaymentClassification(d),
    base =
      '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/payment-classifications',
    headers = { 'Cache-Control': 'private, no-store' }
  const target = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode },
    caseId: id(params, 'caseId'),
  })
  const read = (list: boolean) =>
    defineRoute(
      {
        method: 'GET',
        route: base + (list ? '' : '/:classificationId'),
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const context = {
            actor: await d.currentActor.current(),
            requestId: c.requestId,
            now: d.requestNow?.() ?? new Date(),
          }
          if (list) {
            const parsed = listSchema.safeParse(Object.fromEntries(params))
            if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
            const { dataMode, ...input } = parsed.data
            return {
              status: 200,
              headers,
              body: await service.list(context, { ...target(c.params, dataMode), ...input }),
            }
          }
          const parsed = readSchema.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            headers,
            body: await service.read(context, {
              ...target(c.params, parsed.data.dataMode),
              classificationId: id(c.params, 'classificationId'),
            }),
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
          await service.authorizeReplay(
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
  }
}
