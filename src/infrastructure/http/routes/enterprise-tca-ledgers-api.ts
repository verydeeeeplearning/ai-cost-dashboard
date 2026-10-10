import 'server-only'
import { z } from 'zod'
import { TcaLedgerCommands, type TcaLedgerEdit } from '@/application/tca/ledger-commands'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  costBoundaryRevisionSchema,
  costLineRevisionSchema,
} from '@/infrastructure/persistence/tca-ledger-schema'
import {
  enterpriseDataModeSchema as mode,
  enterpriseUuidSchema as uuid,
  enterpriseEvidenceRefSchema,
  enterprisePeriodSchema,
  enterpriseDecimalSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseTcaApiDependencies } from './enterprise-tca-api'
import { chargeAmountInputSchema } from '@/infrastructure/persistence/tca-unit-charge-schema'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'

const metadata = {
  organizationId: true,
  dataMode: true,
  id: true,
  entityId: true,
  revisionNo: true,
  parentRevisionId: true,
  schemaVersion: true,
  payloadHash: true,
  createdAt: true,
  createdBy: true,
} as const
export const tcaBoundaryFieldsSchema = z
  .strictObject(costBoundaryRevisionSchema.shape)
  .omit(metadata)
export const tcaAssumptionLineFieldsSchema = z
  .strictObject(costLineRevisionSchema.shape)
  .omit({
    ...metadata,
    boundaryRevisionId: true,
    economicEventId: true,
    origin: true,
    provenance: true,
    evidenceLevel: true,
    includedInLineId: true,
    unitCharge: true,
    sourceDecisionFact: true,
  })
  .extend({ includedInLineKey: z.string().min(1).max(200).nullable() })
const unitChargeFields = tcaAssumptionLineFieldsSchema
  .omit({ originalAmount: true, quantity: true, rate: true, rateUnitQuantity: true, fx: true })
  .extend({
    charge: chargeAmountInputSchema.omit({ unitConversion: true, fxConversion: true }).extend({
      unitConversion: enterpriseEvidenceRefSchema.nullable(),
      fxConversion: enterpriseEvidenceRefSchema.nullable(),
    }),
  })
const body = z.strictObject({
  dataMode: mode,
  boundary: tcaBoundaryFieldsSchema,
  lines: z.array(tcaAssumptionLineFieldsSchema).max(1000),
  unitCharges: z.array(unitChargeFields).max(1000).optional(),
  publicRates: z
    .array(
      z.strictObject({
        evidence: enterpriseEvidenceRefSchema,
        quantity: enterpriseDecimalSchema,
        servicePeriod: enterprisePeriodSchema,
        cashDate: z.string().nullable(),
        recognitionPolicy: z.enum(['as_reported', 'calendar_days', 'equal_months']),
        ownerRole: z.string().min(1).max(200),
        scope: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('unallocated') }),
          z.strictObject({ kind: z.literal('direct_workload'), projectWorkloadId: uuid }),
        ]),
        taxRecoverable: z.boolean().nullable(),
      }),
    )
    .max(1000)
    .optional(),
})
const reviseBody = body.extend({
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
})
const query = z.strictObject({ dataMode: mode, revisionId: uuid.optional() })
const fixedQuery = z.strictObject({
  dataMode: mode,
  expectedLedgerHash: z.string().regex(/^[0-9a-f]{64}$/),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
export function createEnterpriseTcaLedgerRoutes(d: EnterpriseTcaApiDependencies) {
  const commands = new TcaLedgerCommands(d),
    base = '/api/organizations/:organizationId/enterprise/tca-ledgers'
  const headers = { 'Cache-Control': 'private, no-store' }
  const createInput = (params: RouteParams, value: z.infer<typeof body>): TcaLedgerEdit => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: value.dataMode },
    ledgerId: null,
    expectedRevisionId: null,
    expectedGeneration: 0,
    boundary: value.boundary,
    lines: value.lines,
    publicRates: value.publicRates ?? [],
    unitCharges: value.unitCharges ?? [],
  })
  const reviseInput = (params: RouteParams, value: z.infer<typeof reviseBody>): TcaLedgerEdit => ({
    ...createInput(params, value),
    ledgerId: id(params, 'ledgerId'),
    expectedRevisionId: value.expectedRevisionId.toLowerCase(),
    expectedGeneration: value.expectedGeneration,
  })
  return {
    tcaLedgerReadFixed: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/tca-ledger-revisions/:revisionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = fixedQuery.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await commands.readFixed(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              { organizationId: id(c.params, 'organizationId'), dataMode: parsed.data.dataMode },
              id(c.params, 'revisionId'),
              parsed.data.expectedLedgerHash,
            ),
            headers,
          }
        },
      },
      d,
    ),
    tcaLedgerCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(c, createInput(c.params, c.body), c.transaction)
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await commands.save(c, createInput(c.params, c.body), c.transaction),
            headers,
          }
        },
      },
      d,
    ),
    tcaLedgerRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:ledgerId/revisions`,
        schema: reviseBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(c, reviseInput(c.params, c.body), c.transaction)
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await commands.save(c, reviseInput(c.params, c.body), c.transaction),
            headers,
          }
        },
      },
      d,
    ),
    tcaLedgerRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:ledgerId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = query.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await commands.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              { organizationId: id(c.params, 'organizationId'), dataMode: parsed.data.dataMode },
              id(c.params, 'ledgerId'),
              parsed.data.revisionId?.toLowerCase() ?? null,
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
