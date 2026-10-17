import 'server-only'
import { z } from 'zod'
import {
  Observations,
  type ObservationDependencies,
} from '@/application/enterprise/use-cases/observations'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { ObservationKind } from '@/domain/enterprise/observation-record'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { PlatformError } from '@/application/platform/platform-errors'
import { observationFieldsSchema } from '@/infrastructure/persistence/enterprise-observation-schema'
import { measurementImportSchema } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { revenueImportSchema } from '@/infrastructure/persistence/revenue-import-schema'
import {
  enterpriseDataModeSchema as mode,
  enterpriseUuidSchema as uuid,
  enterpriseDecimalSchema as dec,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface EnterpriseObservationApiDependencies
  extends ObservationDependencies, MutationRouteDependencies<ObservationTransactionalPorts> {}
const previewFields = measurementImportSchema.omit({
  organizationId: true,
  dataMode: true,
  id: true,
  sourceHash: true,
  capture: true,
  rights: true,
  state: true,
  generation: true,
  validationHash: true,
  createdAt: true,
  createdBy: true,
  records: true,
  errors: true,
  workloadResultMetadata: true,
})
const revenueFields = revenueImportSchema.omit({
  organizationId: true,
  dataMode: true,
  id: true,
  sourceHash: true,
  state: true,
  generation: true,
  validationHash: true,
  createdAt: true,
  createdBy: true,
  records: true,
  errors: true,
})
const previewBody = z.strictObject({
  dataMode: mode,
  fields: previewFields,
  sourceText: z.string().max(5 * 1024 * 1024),
  sourceLocation: z.string().min(1).max(4000),
})
const revenuePreview = z.strictObject({
  dataMode: mode,
  fields: revenueFields,
  sourceText: z.string().max(5 * 1024 * 1024),
})
const validateBody = z.strictObject({
  dataMode: mode,
  expectedGeneration: z.number().int().nonnegative(),
  mappingRevisionId: uuid,
})
const stateBody = z.strictObject({
  dataMode: mode,
  expectedGeneration: z.number().int().nonnegative(),
})
const confirmBody = z.strictObject({
  dataMode: mode,
  datasetId: uuid.optional(),
  expectedImportGeneration: z.number().int().nonnegative(),
  validationHash: z.string().regex(/^[a-f0-9]{64}$/),
  expectedRevisionId: uuid.nullable(),
  expectedGeneration: z.number().int().nonnegative(),
})
const reviseBody = z.strictObject({
  dataMode: mode,
  fields: observationFieldsSchema.refine(
    (v) => !['economic_evaluation', 'revenue_dataset'].includes(v.recordKind),
  ),
  entityId: uuid.optional(),
  expectedRevisionId: uuid.nullable(),
  expectedGeneration: z.number().int().nonnegative(),
})
const evaluateBody = z.strictObject({
  dataMode: mode,
  serviceId: uuid,
  costLedgerRevisionId: uuid,
  outcomeDatasetRevisionId: uuid,
  valueRevisionIds: z.array(uuid).max(100),
  investmentAssumption: dec.nullable(),
})
const readQuery = z.strictObject({
  dataMode: mode,
  revisionId: uuid.optional(),
  revenueRevisionId: uuid.optional(),
  recognitionPolicy: z.enum(['cash_received', 'service_period']).optional(),
})
const kindSchema = z.enum([
  'value_claim',
  'review_condition',
  'review_signal',
  'customer_segment',
  'commercial_plan',
  'revenue_dataset',
  'economic_evaluation',
])
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
function query(request: Request) {
  const url = new URL(request.url)
  if (new Set(url.searchParams.keys()).size !== [...url.searchParams.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = readQuery.safeParse(Object.fromEntries(url.searchParams))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createEnterpriseObservationRoutes(d: EnterpriseObservationApiDependencies) {
  const observations = new Observations(d),
    economic = new EvaluateEconomicValue(d),
    base = '/api/organizations/:organizationId/enterprise'
  const scope = (p: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(p, 'organizationId'),
    dataMode,
  })
  const guard = async (
    c: MutationContext<
      {
        dataMode: 'demo' | 'customer'
        fields?: {
          recordKind?: string
          sourceRevisionId?: string
          state?: string
          duplicateResolution?: string
          evidenceRevisionIds?: readonly string[]
          serviceId?: string
        }
      },
      ObservationTransactionalPorts
    >,
    kind: 'measurement' | 'revenue' | 'observation' | 'economic',
  ) => {
    if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
    const s = scope(c.params, c.body.dataMode),
      k = c.body.fields?.recordKind
    const valueReview =
      k === 'value_claim' &&
      (c.body.fields?.state !== 'draft' || c.body.fields?.duplicateResolution !== 'unresolved')
    assertEnterpriseWriterEnabled(
      d.capabilities,
      kind === 'economic' || k === 'value_claim'
        ? 'values'
        : kind === 'revenue' || k === 'commercial_plan' || k === 'customer_segment'
          ? 'revenue'
          : 'measurements',
    )
    const dataKinds =
      kind === 'economic'
        ? ['value', 'measurement', 'billing']
        : kind === 'revenue'
          ? ['billing']
          : kind === 'measurement'
            ? ['measurement']
            : valueReview
              ? ['value']
              : []
    await c.transaction.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: s.organizationId,
      action:
        kind === 'economic'
          ? 'economic_evaluation.run'
          : kind === 'measurement'
            ? 'measurement.manage'
            : k === 'value_claim'
              ? valueReview
                ? 'value.review'
                : 'value.write'
              : 'enterprise.write',
      references: dataKinds.map((dataKind) => ({
        kind: 'organization' as const,
        organizationId: s.organizationId,
        dataKind: dataKind as 'value' | 'measurement' | 'billing',
      })),
    })
    if (k === 'value_claim' && c.body.fields?.serviceId)
      for (const revisionId of c.body.fields.evidenceRevisionIds ?? [])
        await c.transaction.observationReferences.require(
          s,
          c.body.fields.serviceId,
          'value_evidence',
          revisionId,
          c,
        )
    let source = c.body.fields?.sourceRevisionId
    if (c.params.importId) {
      const importId = id(c.params, 'importId')
      source =
        kind === 'revenue'
          ? (await c.transaction.observations.getRevenueImport(s, importId))?.sourceRevisionId
          : (await c.transaction.measurements.getImport(s, importId))?.sourceRevisionId
      if (!source) throw new PlatformError('NOT_FOUND')
    }
    if (source) {
      const rights = await c.transaction.observationRights.current(s, source)
      if (
        !['read', 'process', 'internal_report'].every(
          (use) => decideEnterpriseSourceUse(rights, use as 'read', c.now.toISOString()).allowed,
        )
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    }
  }
  const requestContext = async () => ({
    actor: await d.currentActor.current(),
    requestId: d.requestId(),
    now: d.requestNow?.() ?? new Date(),
  })
  return {
    measurementPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/measurement-imports`,
        schema: previewBody,
        maxBodyBytes: 6 * 1024 * 1024,
        authorizeReplay: (c) => guard(c, 'measurement'),
        handle: async (c) => ({
          status: 201,
          body: await observations.previewMeasurement(
            c,
            {
              scope: scope(c.params, c.body.dataMode),
              fields: c.body.fields,
              sourceText: c.body.sourceText,
              sourceLocation: c.body.sourceLocation,
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    measurementValidate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/measurement-imports/:importId/validate`,
        schema: validateBody,
        authorizeReplay: (c) => guard(c, 'measurement'),
        handle: async (c) => ({
          status: 200,
          body: await observations.validateMeasurement(
            c,
            {
              scope: scope(c.params, c.body.dataMode),
              importId: id(c.params, 'importId'),
              expectedGeneration: c.body.expectedGeneration,
              mappingRevisionId: c.body.mappingRevisionId,
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    measurementReject: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/measurement-imports/:importId/reject`,
        schema: stateBody,
        authorizeReplay: (c) => guard(c, 'measurement'),
        handle: async (c) => ({
          status: 200,
          body: await observations.rejectMeasurement(
            c,
            {
              scope: scope(c.params, c.body.dataMode),
              importId: id(c.params, 'importId'),
              expectedGeneration: c.body.expectedGeneration,
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    measurementConfirm: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/measurement-imports/:importId/confirm`,
        schema: confirmBody,
        authorizeReplay: (c) => guard(c, 'measurement'),
        handle: async (c) => ({
          status: 201,
          body: await observations.confirmMeasurement(
            c,
            {
              ...c.body,
              scope: scope(c.params, c.body.dataMode),
              importId: id(c.params, 'importId'),
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    measurementRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/measurement-imports/:importId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request)
          return {
            status: 200,
            body: await observations.readMeasurement(
              { ...(await requestContext()), requestId: c.requestId },
              scope(c.params, q.dataMode),
              id(c.params, 'importId'),
              'import',
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    datasetRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/measurement-datasets/:revisionId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request)
          return {
            status: 200,
            body: await observations.readMeasurement(
              { ...(await requestContext()), requestId: c.requestId },
              scope(c.params, q.dataMode),
              id(c.params, 'revisionId'),
              'dataset',
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    datasetHeadRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/measurement-dataset-heads/:datasetId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request)
          return {
            status: 200,
            body: await observations.readMeasurement(
              { ...(await requestContext()), requestId: c.requestId },
              scope(c.params, q.dataMode),
              id(c.params, 'datasetId'),
              'dataset_current',
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    observationRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/observations`,
        schema: reviseBody,
        authorizeReplay: (c) => guard(c, 'observation'),
        handle: async (c) => ({
          status: 201,
          body: await observations.revise(
            c,
            { ...c.body, scope: scope(c.params, c.body.dataMode) },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    observationRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/observations/:recordKind/:entityId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request),
            k = kindSchema.safeParse(c.params.recordKind)
          if (!k.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await observations.read(
              { ...(await requestContext()), requestId: c.requestId },
              {
                scope: scope(c.params, q.dataMode),
                recordKind: k.data as ObservationKind,
                entityId: id(c.params, 'entityId'),
                ...(q.revisionId ? { revisionId: q.revisionId } : {}),
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    commercialPreview: defineRoute(
      {
        method: 'GET',
        route: `${base}/commercial-plans/:revisionId/preview`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request)
          return {
            status: 200,
            body: await observations.commercialPreview(
              { ...(await requestContext()), requestId: c.requestId },
              scope(c.params, q.dataMode),
              id(c.params, 'revisionId'),
              q.revenueRevisionId,
              q.recognitionPolicy,
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    revenuePreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/revenue-imports`,
        schema: revenuePreview,
        maxBodyBytes: 6 * 1024 * 1024,
        authorizeReplay: (c) => guard(c, 'revenue'),
        handle: async (c) => ({
          status: 201,
          body: await observations.previewRevenue(
            c,
            {
              scope: scope(c.params, c.body.dataMode),
              fields: c.body.fields,
              sourceText: c.body.sourceText,
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    revenueRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/revenue-imports/:importId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request),
            s = scope(c.params, q.dataMode)
          const body = await observations.readRevenueImport(
            { ...(await requestContext()), requestId: c.requestId },
            s,
            id(c.params, 'importId'),
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      d,
    ),
    revenueValidate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/revenue-imports/:importId/validate`,
        schema: stateBody,
        authorizeReplay: (c) => guard(c, 'revenue'),
        handle: async (c) => ({
          status: 200,
          body: await observations.validateRevenue(
            c,
            scope(c.params, c.body.dataMode),
            id(c.params, 'importId'),
            c.body.expectedGeneration,
            c.transaction,
          ),
        }),
      },
      d,
    ),
    revenueReject: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/revenue-imports/:importId/reject`,
        schema: stateBody,
        authorizeReplay: (c) => guard(c, 'revenue'),
        handle: async (c) => ({
          status: 200,
          body: await observations.rejectRevenue(
            c,
            scope(c.params, c.body.dataMode),
            id(c.params, 'importId'),
            c.body.expectedGeneration,
            c.transaction,
          ),
        }),
      },
      d,
    ),
    revenueConfirm: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/revenue-imports/:importId/confirm`,
        schema: confirmBody,
        authorizeReplay: (c) => guard(c, 'revenue'),
        handle: async (c) => ({
          status: 201,
          body: await observations.confirmRevenue(
            c,
            {
              ...c.body,
              scope: scope(c.params, c.body.dataMode),
              importId: id(c.params, 'importId'),
            },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    economicEvaluate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/economic-evaluations`,
        schema: evaluateBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await economic.authorizeReplay(
            c,
            { ...c.body, scope: scope(c.params, c.body.dataMode) },
            c.transaction,
          )
        },
        handle: async (c) => ({
          status: 201,
          body: await economic.execute(
            c,
            { ...c.body, scope: scope(c.params, c.body.dataMode) },
            c.transaction,
          ),
        }),
      },
      d,
    ),
    economicRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/economic-evaluations/:runId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = query(c.request)
          return {
            status: 200,
            body: await observations.read(
              { ...(await requestContext()), requestId: c.requestId },
              {
                scope: scope(c.params, q.dataMode),
                recordKind: 'economic_evaluation',
                revisionId: id(c.params, 'runId'),
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
  }
}
export type EnterpriseObservationRouteId = keyof ReturnType<
  typeof createEnterpriseObservationRoutes
>
