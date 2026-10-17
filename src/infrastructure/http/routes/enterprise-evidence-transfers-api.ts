import 'server-only'
import { z } from 'zod'
import type { EnterpriseEvidenceTransfers } from '@/application/enterprise/use-cases/evidence-transfers'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { defineMutationRoute, type MutationRouteDependencies, type MutationContext } from '../route'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { supplyChainEvidenceSelectionSchema } from '@/infrastructure/persistence/public-evidence-selection-schema'
import { PlatformError } from '@/application/platform/platform-errors'

const previewBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  format: z.literal('token-supply-chain/1'),
  version: z.literal(1),
  expectedCaseRevisionId: enterpriseUuidSchema,
  requirementRevisionId: enterpriseUuidSchema.nullable(),
  selection: supplyChainEvidenceSelectionSchema,
})
const saveBody = previewBody.extend({
  expectedGeneration: z.number().int().positive(),
  expectedPreviewHash: z.string().regex(/^[a-f0-9]{64}$/),
})
const id = (value: unknown) => {
  const parsed = enterpriseUuidSchema.safeParse(value)
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
const requestContext = (c: MutationContext<unknown, EnterpriseTransactionalPorts>) => ({
  actor: c.actor,
  requestId: c.requestId,
  now: c.now,
})

export function createEvidenceTransferRoutes(
  d: MutationRouteDependencies<EnterpriseTransactionalPorts> & {
    readonly transfers: Pick<EnterpriseEvidenceTransfers, 'preview' | 'save' | 'authorizeReplay'>
  },
) {
  const scope = (
    c: MutationContext<z.infer<typeof previewBody>, EnterpriseTransactionalPorts>,
  ) => ({ organizationId: id(c.params.organizationId), dataMode: c.body.dataMode })
  return {
    preview: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evidence-transfers/preview',
        schema: previewBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => ({
          status: 200,
          headers: { 'Cache-Control': 'private, no-store' },
          body: await d.transfers.preview(requestContext(c), scope(c), id(c.params.caseId), c.body),
        }),
      },
      d,
    ),
    save: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evidence-transfers',
        schema: saveBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await d.transfers.authorizeReplay(
            requestContext(c),
            scope(c),
            id(c.params.caseId),
            c.body,
            c.transaction,
            c.idempotencyKey ?? undefined,
          )
        },
        handle: async (c) => {
          if (!c.transaction || c.idempotencyKey === null)
            throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await d.transfers.save(
              requestContext(c),
              scope(c),
              id(c.params.caseId),
              c.body,
              c.idempotencyKey,
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
