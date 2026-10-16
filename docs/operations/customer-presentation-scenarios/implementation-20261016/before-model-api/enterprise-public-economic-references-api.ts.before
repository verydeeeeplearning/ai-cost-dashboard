import 'server-only'
import { z } from 'zod'
import type { Clock } from '@/application/ports/clock'
import type { Actor } from '@/domain/platform/access/authorize'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  PUBLIC_ECONOMIC_KINDS,
  PUBLIC_ECONOMIC_PURPOSES,
} from '@/domain/enterprise/public-economic-reference'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceAccessReader,
} from '@/application/enterprise/ports/public-economic-references'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import { ReadPublicEconomicInputs } from '@/application/enterprise/use-cases/read-public-economic-inputs'
import {
  enterpriseDataModeSchema,
  enterprisePeriodSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface PublicEconomicReferenceApiDependencies extends MutationRouteDependencies<EnterpriseTransactionalPorts> {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly reader: PublicEconomicInputReader
  readonly access: PublicEconomicReferenceAccessReader
  readonly clock: Clock
}
const querySchema = z.strictObject({ dataMode: enterpriseDataModeSchema })
const bodySchema = querySchema.extend({
  reference: z.strictObject({
    kind: z.enum(PUBLIC_ECONOMIC_KINDS),
    revisionId: z.string().min(1).max(4000),
    itemId: z.string().min(1).max(4000),
    expectedNormalizedHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  purpose: z.enum(PUBLIC_ECONOMIC_PURPOSES),
  period: enterprisePeriodSchema,
  expectedUnit: z.string().trim().min(1).max(100),
  expectedCurrency: z.string().length(3).nullable(),
  conditions: z
    .record(z.string().min(1).max(80), z.string().min(1).max(1000))
    .refine((value) => Object.keys(value).length <= 64),
  temporalPolicy: z.enum(['effective_period', 'snapshot_reference']),
})
const inputsSchema = bodySchema
  .omit({ reference: true })
  .extend({ kind: z.enum(PUBLIC_ECONOMIC_KINDS) })
function scope(params: RouteParams, dataMode: 'demo' | 'customer'): EnterpriseScope {
  const parsed = enterpriseUuidSchema.safeParse(params.organizationId)
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return { organizationId: parsed.data.toLowerCase(), dataMode }
}
export function createPublicEconomicReferenceRoutes(d: PublicEconomicReferenceApiDependencies) {
  const inspector = new InspectPublicEconomicReference(d),
    base = '/api/organizations/:organizationId/enterprise/public-economic-references'
  const headers = { 'Cache-Control': 'private, no-store' }
  const authorize = (actor: Actor, target: EnterpriseScope) =>
    d.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor,
        organizationId: target.organizationId,
        action: 'enterprise.read',
      }),
    )
  return {
    inputs: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/inputs',
        schema: inputsSchema,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          const { dataMode, ...usage } = c.body,
            target = scope(c.params, dataMode)
          await authorize(c.actor, target)
          const result = await new ReadPublicEconomicInputs(d).execute({
            ...usage,
            use: 'internal_report',
          })
          await authorize(c.actor, target)
          return { status: 200, body: { context: target, ...result }, headers }
        },
      },
      d,
    ),
    inventory: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const search = new URL(c.request.url).searchParams
          const query = querySchema.safeParse(Object.fromEntries(search))
          if (new Set(search.keys()).size !== [...search.keys()].length || !query.success)
            throw new PlatformError('MALFORMED_REQUEST')
          const target = scope(c.params, query.data.dataMode),
            actor = await d.currentActor.current()
          await authorize(actor, target)
          const items = await d.reader.list()
          await authorize(actor, target)
          return { status: 200, body: { context: target, items }, headers }
        },
      },
      d,
    ),
    inspect: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/inspect',
        schema: bodySchema,
        // 비교 조건을 받는 읽기 전용 검사입니다. 원천·권리·평가·감사를 저장하지 않습니다.
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => {
          const { dataMode, reference, ...usage } = c.body,
            target = scope(c.params, dataMode)
          await authorize(c.actor, target)
          const result = await inspector.execute(reference, { ...usage, use: 'internal_report' })
          await authorize(c.actor, target)
          return { status: 200, body: { context: target, ...result }, headers }
        },
      },
      d,
    ),
  }
}
