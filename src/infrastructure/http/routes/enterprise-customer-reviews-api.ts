import 'server-only'
import { z } from 'zod'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { ENTERPRISE_EVIDENCE_FIXTURE_IDS } from '@/application/enterprise/evidence-demo-fixtures'
import type { EnterpriseCustomerReviewUnitOfWork } from '@/application/enterprise/ports/customer-review-unit-of-work'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
const fixed = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/)
const reference = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('gpu_price'), revisionId: fixed, entryId: fixed }),
  z.strictObject({ kind: z.literal('benchmark'), revisionId: fixed, curveId: fixed }),
  z.strictObject({
    kind: z.literal('exchange_rate'),
    revisionId: fixed,
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
])
const body = z.strictObject({
  fixtureId: z.enum(ENTERPRISE_EVIDENCE_FIXTURE_IDS),
  publicReferences: z.array(reference).max(64).optional(),
})
const query = z.strictObject({ dataMode: z.literal('customer') })
const id = (params: RouteParams, key: string) => {
  const value = uuid.safeParse(params[key])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data.toLowerCase()
}
export interface EnterpriseCustomerReviewApiDependencies extends MutationRouteDependencies {
  readonly customerReviewUnitOfWork: EnterpriseCustomerReviewUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly customerReviewWriterEnabled: boolean
}
export function createEnterpriseCustomerReviewRoutes(d: EnterpriseCustomerReviewApiDependencies) {
  const useCase = new CreateEnterpriseCustomerReview(d.ids, {
    unitOfWork: d.customerReviewUnitOfWork,
    hasher: d.hasher,
  })
  const headers = { 'Cache-Control': 'private, no-store' }
  return {
    customerReviewCreate: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/enterprise/customer-reviews',
        schema: body,
        // 고유 범위 command receipt로 재전송을 대사하고 commit 후 새 snapshot의 현재 권한 검사를 유지한다.
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          if (!d.customerReviewWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          const command = uuid.safeParse(c.idempotencyKey)
          if (!command.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const value = await useCase.execute(c, {
            scope: { organizationId: id(c.params, 'organizationId'), dataMode: 'customer' },
            fixtureId: c.body.fixtureId,
            publicReferences: c.body.publicReferences,
            logicalCommandId: command.data.toLowerCase(),
          })
          return { status: 201, body: value, headers }
        },
      },
      d,
    ),
    customerReviewRead: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/customer-reviews/:reviewId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if (
            new Set(params.keys()).size !== [...params.keys()].length ||
            !query.safeParse(Object.fromEntries(params)).success
          )
            throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await useCase.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              { organizationId: id(c.params, 'organizationId'), dataMode: 'customer' },
              id(c.params, 'reviewId'),
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
