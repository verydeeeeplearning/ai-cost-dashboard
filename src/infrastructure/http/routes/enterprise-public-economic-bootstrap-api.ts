import 'server-only'
import { z } from 'zod'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import { PreparePublicEconomicSources } from '@/application/enterprise/use-cases/prepare-public-economic-sources'
import { PreparePublicApiPriceEvidence } from '@/application/enterprise/use-cases/prepare-public-api-price-evidence'
import { PreparePublicCapacityEvidence } from '@/application/enterprise/use-cases/prepare-public-capacity-evidence'
import { PlatformError } from '@/application/platform/platform-errors'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationRouteDependencies } from '../route'

export function createPublicEconomicBootstrapRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    evidence: EnterpriseEvidenceCommandDependencies
  },
) {
  const sources = new PreparePublicEconomicSources({
    evidence: d.evidence,
    plans: preparePublishedPublicEconomicSources(),
  })
  return {
    captureCapacity: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/public-economic-references/capacity-capture',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          reference: z.strictObject({
            kind: z.enum(['benchmark', 'gpu_price']),
            revisionId: z.string().min(1).max(4000),
            itemId: z.string().min(1).max(4000),
            expectedNormalizedHash: z.string().regex(/^[a-f0-9]{64}$/),
          }),
        }),
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await new PreparePublicCapacityEvidence(d.evidence).prepare(
            c,
            {
              organizationId: enterpriseUuidSchema.parse(c.params.organizationId),
              dataMode: c.body.dataMode,
            },
            c.body.reference,
            c.transaction,
            false,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await new PreparePublicCapacityEvidence(d.evidence).prepare(
              c,
              {
                organizationId: enterpriseUuidSchema.parse(c.params.organizationId),
                dataMode: c.body.dataMode,
              },
              c.body.reference,
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    captureApiPrice: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/public-economic-references/api-price-capture',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          reference: z.strictObject({
            kind: z.literal('api_price'),
            revisionId: z.string().min(1).max(4000),
            itemId: z.string().min(1).max(4000),
            expectedNormalizedHash: z.string().regex(/^[a-f0-9]{64}$/),
          }),
        }),
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const scope = {
            organizationId: enterpriseUuidSchema.parse(c.params.organizationId),
            dataMode: c.body.dataMode,
          }
          await new PreparePublicApiPriceEvidence(d.evidence).prepare(
            c,
            scope,
            c.body.reference,
            c.transaction,
            false,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const scope = {
            organizationId: enterpriseUuidSchema.parse(c.params.organizationId),
            dataMode: c.body.dataMode,
          }
          return {
            status: 201,
            body: await new PreparePublicApiPriceEvidence(d.evidence).prepare(
              c,
              scope,
              c.body.reference,
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    prepare: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/enterprise/public-economic-references/prepare',
        schema: z.strictObject({ dataMode: z.enum(['demo', 'customer']) }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await c.transaction.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId)
          if (!organizationId.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 201,
            body: await sources.execute(
              c,
              { organizationId: organizationId.data, dataMode: c.body.dataMode },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
