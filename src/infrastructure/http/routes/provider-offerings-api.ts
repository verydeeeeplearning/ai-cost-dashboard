import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  ProviderOfferings,
  type ProviderOfferingDependencies,
} from '@/application/providers/provider-offerings'
import type { ProviderOfferingWritePorts } from '@/application/providers/ports/provider-offering-repository'
import type {
  ProviderEvidenceLink,
  ProviderEvidenceRole,
} from '@/domain/providers/provider-offering'
import {
  enterpriseUuidSchema as id,
  enterpriseDataModeSchema as mode,
  enterpriseDecimalSchema as decimal,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  providerOfferingFieldsSchema as offering,
  providerPriceFieldsSchema as price,
  providerApplicationFieldsSchema as application,
} from '@/infrastructure/persistence/provider-offering-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface ProviderOfferingApiDependencies
  extends ProviderOfferingDependencies, MutationRouteDependencies<ProviderOfferingWritePorts> {}
const generation = z.number().int().nonnegative(),
  headers = { 'Cache-Control': 'private, no-store' }
const create = z.strictObject({ dataMode: mode, ...offering.shape }),
  revise = create.extend({ expectedRevisionId: id, expectedGeneration: generation })
const priceBody = z.strictObject({
  dataMode: mode,
  offeringRevisionId: id,
  previousPriceRevisionId: id.nullable(),
  ...price.shape,
})
const applicationBody = z.strictObject({
  dataMode: mode,
  offeringRevisionId: id,
  expectedRevisionId: id.nullable(),
  expectedGeneration: generation,
  ...application.shape,
})
const freezeBody = z.strictObject({
  dataMode: mode,
  offeringRevisionId: id,
  priceRevisionId: id,
  publicAssessmentRevisionId: id.nullable(),
  technicalMeasurementRevisionId: id.nullable(),
  quantity: decimal,
  purpose: z.enum(['calculation_input', 'approval_input']),
})
function key(p: RouteParams, name: string) {
  const v = id.safeParse(p[name])
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data.toLowerCase()
}
function query<T>(r: Request, s: z.ZodType<T>) {
  const p = new URL(r.url).searchParams
  if (new Set(p.keys()).size !== [...p.keys()].length) throw new PlatformError('MALFORMED_REQUEST')
  const v = s.safeParse(Object.fromEntries(p))
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data
}
export function createProviderOfferingRoutes(deps: ProviderOfferingApiDependencies) {
  const service = new ProviderOfferings(deps),
    base = '/api/organizations/:organizationId/enterprise/provider-offerings'
  const scope = (p: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: key(p, 'organizationId'),
    dataMode,
  })
  const requestContext = async (c: { requestId: string }) => ({
    requestId: c.requestId,
    actor: await deps.currentActor.current(),
    now: deps.requestNow?.() ?? new Date(),
  })
  function tx<T>(c: MutationContext<T, ProviderOfferingWritePorts>) {
    if (!c.transaction || !c.idempotencyKey) throw new PlatformError('INTEGRITY_VIOLATION')
    return c.transaction
  }
  async function replay(
    c: MutationContext<
      {
        dataMode: 'demo' | 'customer'
        offeringRevisionId?: string
        expectedRevisionId?: string | null
        priceRevisionId?: string
        publicAssessmentRevisionId?: string | null
        technicalMeasurementRevisionId?: string | null
        evidence?: ProviderEvidenceLink | null
        channel?: 'public_assessment' | 'technical_measurement'
      },
      ProviderOfferingWritePorts
    >,
  ) {
    const p = tx(c),
      s = scope(c.params, c.body.dataMode),
      owner = c.params.offeringId ? key(c.params, 'offeringId') : null,
      revision = c.body.offeringRevisionId ?? c.body.expectedRevisionId ?? null,
      links: { link: ProviderEvidenceLink; role: ProviderEvidenceRole }[] = []
    if (c.body.evidence) links.push({ link: c.body.evidence, role: c.body.channel ?? 'price' })
    if (c.body.priceRevisionId) {
      const price = await p.providerOfferings.getPrice(s, c.body.priceRevisionId)
      if (!price || price.offeringId !== owner || price.offeringRevisionId !== revision)
        throw new PlatformError('NOT_FOUND')
      links.push({ link: price.evidence, role: 'price' })
    }
    for (const [appId, channel] of [
      [c.body.publicAssessmentRevisionId, 'public_assessment'],
      [c.body.technicalMeasurementRevisionId, 'technical_measurement'],
    ] as const)
      if (appId) {
        const app = await p.providerOfferings.getApplication(s, appId)
        if (
          !app ||
          app.offeringId !== owner ||
          app.offeringRevisionId !== revision ||
          app.channel !== channel
        )
          throw new PlatformError('NOT_FOUND')
        if (app.evidence) links.push({ link: app.evidence, role: channel })
      }
    await service.authorizeReplay(c, s, owner, revision, links, p)
  }
  return {
    create: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: create,
        authorizeReplay: (c) => replay(c),
        handle: async (c) => {
          const { dataMode, ...fields } = c.body
          return {
            status: 201,
            headers,
            body: await service.create(
              c,
              { scope: scope(c.params, dataMode), fields, logicalCommandId: c.idempotencyKey! },
              tx(c),
            ),
          }
        },
      },
      deps,
    ),
    revise: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:offeringId/revisions',
        schema: revise,
        authorizeReplay: (c) => replay(c),
        handle: async (c) => {
          const { dataMode, expectedRevisionId, expectedGeneration, ...fields } = c.body
          return {
            status: 201,
            headers,
            body: await service.revise(
              c,
              {
                scope: scope(c.params, dataMode),
                offeringId: key(c.params, 'offeringId'),
                fields,
                expectedRevisionId,
                expectedGeneration,
                logicalCommandId: c.idempotencyKey!,
              },
              tx(c),
            ),
          }
        },
      },
      deps,
    ),
    price: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:offeringId/prices',
        schema: priceBody,
        authorizeReplay: (c) => replay(c),
        handle: async (c) => {
          const { dataMode, offeringRevisionId, previousPriceRevisionId, ...fields } = c.body
          return {
            status: 201,
            headers,
            body: await service.recordPrice(
              c,
              {
                scope: scope(c.params, dataMode),
                offeringId: key(c.params, 'offeringId'),
                offeringRevisionId,
                previousPriceRevisionId,
                fields,
                logicalCommandId: c.idempotencyKey!,
              },
              tx(c),
            ),
          }
        },
      },
      deps,
    ),
    application: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:offeringId/applications',
        schema: applicationBody,
        authorizeReplay: (c) => replay(c),
        handle: async (c) => {
          const {
            dataMode,
            offeringRevisionId,
            expectedRevisionId,
            expectedGeneration,
            ...fields
          } = c.body
          return {
            status: 201,
            headers,
            body: await service.recordApplication(
              c,
              {
                scope: scope(c.params, dataMode),
                offeringId: key(c.params, 'offeringId'),
                offeringRevisionId,
                expectedRevisionId,
                expectedGeneration,
                fields,
                logicalCommandId: c.idempotencyKey!,
              },
              tx(c),
            ),
          }
        },
      },
      deps,
    ),
    freeze: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/:offeringId/frozen-inputs',
        schema: freezeBody,
        authorizeReplay: (c) => replay(c),
        handle: async (c) => {
          const { dataMode, ...input } = c.body
          return {
            status: 201,
            headers,
            body: await service.freeze(
              c,
              {
                scope: scope(c.params, dataMode),
                offeringId: key(c.params, 'offeringId'),
                ...input,
                logicalCommandId: c.idempotencyKey!,
              },
              tx(c),
            ),
          }
        },
      },
      deps,
    ),
    read: defineRoute(
      {
        method: 'GET',
        requires: ['database', 'auth'],
        route: base + '/:offeringId',
        handle: async (c) => {
          const q = query(c.request, z.strictObject({ dataMode: mode, revisionId: id.optional() }))
          return {
            status: 200,
            headers,
            body: await service.read(
              await requestContext(c),
              scope(c.params, q.dataMode),
              key(c.params, 'offeringId'),
              q.revisionId,
            ),
          }
        },
      },
      deps,
    ),
    prices: defineRoute(
      {
        method: 'GET',
        requires: ['database', 'auth'],
        route: base + '/:offeringId/prices',
        handle: async (c) => {
          const q = query(c.request, z.strictObject({ dataMode: mode, offeringRevisionId: id }))
          return {
            status: 200,
            headers,
            body: await service.prices(
              await requestContext(c),
              scope(c.params, q.dataMode),
              key(c.params, 'offeringId'),
              q.offeringRevisionId,
            ),
          }
        },
      },
      deps,
    ),
    readFrozen: defineRoute(
      {
        method: 'GET',
        requires: ['database', 'auth'],
        route: base + '/:offeringId/frozen-inputs/:inputId',
        handle: async (c) => {
          const q = query(c.request, z.strictObject({ dataMode: mode }))
          return {
            status: 200,
            headers,
            body: await service.readFrozen(
              await requestContext(c),
              scope(c.params, q.dataMode),
              key(c.params, 'offeringId'),
              key(c.params, 'inputId'),
            ),
          }
        },
      },
      deps,
    ),
    list: defineRoute(
      {
        method: 'GET',
        requires: ['database', 'auth'],
        route: base,
        handle: async (c) => {
          const q = query(
            c.request,
            z.strictObject({
              dataMode: mode,
              limit: z.coerce.number().int().min(1).max(100).default(50),
            }),
          )
          return {
            status: 200,
            headers,
            body: await service.list(await requestContext(c), scope(c.params, q.dataMode), q.limit),
          }
        },
      },
      deps,
    ),
  }
}
