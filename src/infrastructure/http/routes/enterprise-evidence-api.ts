import 'server-only'
import { z } from 'zod'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { TransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type {
  EnterpriseEvidenceWriteContext,
  EnterpriseEvidenceUnitOfWork,
} from '@/application/enterprise/ports/evidence-unit-of-work'
import type { EnterpriseEvidenceReadUnitOfWork } from '@/application/enterprise/ports/evidence-read-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type {
  RecordEnterpriseEvidenceAudit,
  EnterpriseEvidenceAuditEvent,
} from '@/application/enterprise/ports/evidence-audit'
import type { EnterprisePublicEvidenceReader } from '@/application/enterprise/ports/public-evidence-reader'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
import { ReviewEnterprisePublicObservations } from '@/application/enterprise/use-cases/review-public-observations'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { ReviewEnterprisePublicReference } from '@/application/enterprise/use-cases/review-public-reference'
import { ListEnterpriseRequiredEvidence } from '@/application/enterprise/use-cases/list-required-evidence'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '@/application/enterprise/evidence-demo-fixtures'
import { PlatformError } from '@/application/platform/platform-errors'
import { ENTERPRISE_SOURCE_KINDS } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  enterpriseEvidenceContextSchema,
  enterpriseEvidenceSourceSchema,
  enterpriseEvidenceRightsSchema,
  enterpriseApplicabilityRevisionSchema,
  enterpriseEvidenceCaptureRevisionSchema,
  enterpriseEvidenceRevisionSchema,
} from '@/infrastructure/persistence/enterprise-evidence-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type MutationContext,
  type RouteParams,
} from '../route'
type EvidenceTransaction = TransactionalPorts & EnterpriseEvidenceWriteContext
export interface EnterpriseEvidenceApiDependencies extends MutationRouteDependencies<EvidenceTransaction> {
  readonly evidenceUow: EnterpriseEvidenceUnitOfWork
  readonly evidenceReadUow: EnterpriseEvidenceReadUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly clock: Clock
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly evidenceWriterEnabled: boolean
  readonly publicEvidence: EnterprisePublicEvidenceReader
  readonly recordEvidenceAudit: RecordEnterpriseEvidenceAudit
}
const head = z.strictObject({
  revisionId: enterpriseUuidSchema.nullable(),
  generation: z.number().int().nonnegative(),
})
const reasonCode = z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/)
const source = enterpriseEvidenceSourceSchema.shape
const rights = enterpriseEvidenceRightsSchema.shape
const applicability = enterpriseApplicabilityRevisionSchema.shape
const sourceBody = z.strictObject({
  context: enterpriseEvidenceContextSchema,
  sourceId: enterpriseUuidSchema.nullable(),
  expected: head,
  correction: z.strictObject({ expected: head, reasonCode }).nullable(),
  fields: z.strictObject({
    sourceKind: source.sourceKind,
    publisher: source.publisher,
    sourceLocation: source.sourceLocation,
    accessMethod: source.accessMethod,
    sourceUnit: source.sourceUnit,
    sourceSchemaVersion: source.sourceSchemaVersion,
    catalogSourceId: source.catalogSourceId,
  }),
})
const stateBody = z.strictObject({
  context: enterpriseEvidenceContextSchema,
  expected: head,
  state: z.enum(['available', 'withdrawn', 'access_restricted']),
  reasonCode,
})
const rightsBody = z.strictObject({
  context: enterpriseEvidenceContextSchema,
  expected: head,
  review: z.strictObject({
    evidenceLocation: rights.evidenceLocation,
    permissions: rights.permissions,
    validFrom: rights.validFrom,
    validUntil: rights.validUntil,
    attribution: rights.attribution,
    restrictions: rights.restrictions,
  }),
})
const applicabilityBody = z.strictObject({
  context: enterpriseEvidenceContextSchema,
  review: z.strictObject({
    evidenceContext: applicability.evidenceContext,
    evidenceRevisionId: applicability.evidenceRevisionId,
    target: applicability.target,
    status: applicability.status,
    reviewedAs: applicability.reviewedAs,
    differences: applicability.differences,
    reason: applicability.reason,
  }),
})
const evidenceFields = enterpriseEvidenceRevisionSchema.shape
const recordBody = z.strictObject({
  context: enterpriseEvidenceContextSchema,
  sourceRevisionId: enterpriseUuidSchema,
  rightsRevisionId: enterpriseUuidSchema,
  capture: enterpriseEvidenceCaptureRevisionSchema.shape.capture,
  storage: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('none') }),
    z.strictObject({ kind: z.literal('catalog'), evidenceId: enterpriseUuidSchema }),
  ]),
  fields: z.strictObject({
    obtainedBy: evidenceFields.obtainedBy,
    method: evidenceFields.method,
    population: evidenceFields.population,
    measurementBoundary: evidenceFields.measurementBoundary,
    originalUnit: evidenceFields.originalUnit,
    completeness: evidenceFields.completeness,
    missingScope: evidenceFields.missingScope,
    referenceRevisionId: evidenceFields.referenceRevisionId,
    syntheticDependency: z.boolean(),
  }),
})
const fixedQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  evidenceScope: z.enum(['public', 'organization']),
  applicabilityScope: z.enum(['public', 'organization']),
  dataType: z.enum(ENTERPRISE_SOURCE_KINDS),
  applicabilityRevisionId: enterpriseUuidSchema,
  targetRevisionId: enterpriseUuidSchema,
})
const needQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  fixtureId: z.enum(ENTERPRISE_EVIDENCE_FIXTURE_IDS),
})
const publicQuery = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('gpu_price'),
    revisionId: z.string().min(1).max(200),
    entryId: z.string().min(1).max(200),
    purpose: z.literal('cost_reference'),
  }),
  z.strictObject({
    kind: z.literal('benchmark'),
    revisionId: z.string().min(1).max(200),
    curveId: z.string().min(1).max(1000),
    purpose: z.literal('throughput_reference'),
  }),
  z.strictObject({
    kind: z.literal('exchange_rate'),
    revisionId: z.string().min(1).max(200),
    currency: z.string().regex(/^[A-Z]{3}$/),
    purpose: z.literal('exchange_reference'),
  }),
])
function routeId(params: RouteParams, key: string) {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = schema.safeParse(Object.fromEntries(params))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
/** 공통 인증·멱등 transaction을 주입합니다. 고객 원문 연결은 현재 범위에서 비활성 상태입니다. */
export function createEnterpriseEvidenceRoutes(deps: EnterpriseEvidenceApiDependencies) {
  const command = { uow: deps.evidenceUow, clock: deps.clock, hasher: deps.hasher, ids: deps.ids }
  const record = new RecordEnterpriseEvidence(command)
  const revise = new ReviseEnterpriseEvidence(command),
    change = new ChangeEnterpriseEvidenceState(command)
  const reviewRights = new ReviewEnterpriseSourceRights(command),
    recordApplicability = new RecordEnterpriseApplicability(command)
  const read = new ReadEnterpriseEvidenceState({
    readUow: deps.evidenceReadUow,
    currentAccess: deps.currentAccess,
    clock: deps.clock,
  })
  const needs = new ListEnterpriseRequiredEvidence({
    evidence: read,
    currentAccess: deps.currentAccess,
  })
  const publicReview = new ReviewEnterprisePublicReference(deps.publicEvidence)
  const observations = new ReviewEnterprisePublicObservations(
    new FixedEnterprisePublicObservationReader(),
    deps.clock,
  )
  const base = '/api/enterprise/evidence'
  async function authorize(
    context: MutationContext<{ context: EnterpriseEvidenceContext }, EvidenceTransaction>,
  ) {
    if (
      !deps.evidenceWriterEnabled ||
      (context.body.context.scope === 'organization' &&
        context.body.context.dataMode === 'customer')
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (context.transaction === null) throw new PlatformError('INTEGRITY_VIOLATION')
    return context.transaction.evidenceAccess.requireEvidenceWrite(
      context.actor,
      context.body.context,
    )
  }
  async function audit(
    context: MutationContext<unknown, EvidenceTransaction>,
    revision: EnterpriseRevision,
    evidenceContext: EnterpriseEvidenceContext,
    action: EnterpriseEvidenceAuditEvent['action'],
    reason: string,
    targetId: string,
    beforeRevisionId: string | null,
  ) {
    if (context.transaction === null || context.actor.kind !== 'user')
      throw new PlatformError('INTEGRITY_VIOLATION')
    await deps.recordEvidenceAudit(
      { ...context, actor: { ...context.actor, userId: revision.createdBy } },
      {
        action,
        organizationId:
          evidenceContext.scope === 'organization' ? evidenceContext.organizationId : null,
        targetId,
        beforeRevisionId,
        afterRevisionId: revision.id,
        details: {
          revisionId: revision.id,
          generation: revision.revisionNo,
          dataMode: evidenceContext.scope === 'public' ? 'public' : evidenceContext.dataMode,
          reasonCode: reason,
        },
      },
      context.transaction.audit,
    )
  }
  return {
    evidenceRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/sources`,
        schema: sourceBody,
        authorizeReplay: authorize,
        handle: async (context) => {
          await authorize(context)
          const { context: evidenceContext, ...input } = context.body
          const result = await revise.execute(
            context.actor,
            evidenceContext,
            input,
            context.transaction!,
          )
          await audit(
            context,
            result.source,
            evidenceContext,
            input.sourceId === null
              ? 'enterprise.evidence.source_created'
              : 'enterprise.evidence.source_revised',
            input.correction?.reasonCode ?? 'PUBLIC_SOURCE_REGISTERED',
            result.source.entityId,
            result.source.parentRevisionId,
          )
          return { status: 201, body: result, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
    evidenceChangeState: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/sources/:sourceRevisionId/state`,
        schema: stateBody,
        authorizeReplay: authorize,
        handle: async (context) => {
          await authorize(context)
          const { context: evidenceContext, expected, ...input } = context.body
          const sourceId = routeId(context.params, 'sourceRevisionId')
          const result = await change.execute(
            context.actor,
            evidenceContext,
            sourceId,
            input,
            expected,
            context.transaction!,
          )
          await audit(
            context,
            result,
            evidenceContext,
            'enterprise.evidence.state_changed',
            input.reasonCode,
            sourceId,
            result.parentRevisionId,
          )
          return { status: 201, body: result }
        },
      },
      deps,
    ),
    evidenceReviewRights: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/sources/:sourceRevisionId/rights`,
        schema: rightsBody,
        authorizeReplay: authorize,
        handle: async (context) => {
          await authorize(context)
          const sourceId = routeId(context.params, 'sourceRevisionId')
          const result = await reviewRights.execute(
            context.actor,
            context.body.context,
            sourceId,
            context.body.review,
            context.body.expected,
            context.transaction!,
          )
          await audit(
            context,
            result,
            context.body.context,
            'enterprise.evidence.rights_reviewed',
            'RIGHTS_REVIEWED',
            sourceId,
            result.parentRevisionId,
          )
          return { status: 201, body: result }
        },
      },
      deps,
    ),
    evidenceRecordApplicability: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/applicability`,
        schema: applicabilityBody,
        authorizeReplay: authorize,
        handle: async (context) => {
          await authorize(context)
          const result = await recordApplicability.execute(
            context.actor,
            context.body.context,
            context.body.review,
            context.transaction!,
          )
          await audit(
            context,
            result,
            context.body.context,
            'enterprise.evidence.applicability_recorded',
            'APPLICABILITY_REVIEWED',
            result.evidenceRevisionId,
            null,
          )
          return { status: 201, body: result }
        },
      },
      deps,
    ),
    evidenceRecord: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/revisions`,
        schema: recordBody,
        authorizeReplay: authorize,
        handle: async (context) => {
          await authorize(context)
          const { context: evidenceContext, ...input } = context.body
          const result = await record.execute(
            context.actor,
            evidenceContext,
            input,
            null,
            context.transaction!,
          )
          await audit(
            context,
            result.evidence,
            evidenceContext,
            'enterprise.evidence.recorded',
            'EVIDENCE_RECORDED',
            result.evidence.entityId,
            null,
          )
          return { status: 201, body: result }
        },
      },
      deps,
    ),
    evidenceReadFixed: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/evidence/:evidenceRevisionId',
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, fixedQuery),
            scope = {
              organizationId: routeId(context.params, 'organizationId'),
              dataMode: parsed.dataMode,
            }
          const ref = {
            scope: parsed.evidenceScope,
            dataType: parsed.dataType,
            revisionId: routeId(context.params, 'evidenceRevisionId'),
            applicabilityRevisionId: parsed.applicabilityRevisionId,
            ...(parsed.evidenceScope === 'organization' ? scope : {}),
          }
          const body = await read.execute(await deps.currentActor.current(), scope, {
            ref: ref as Parameters<typeof read.execute>[2]['ref'],
            targetRevisionId: parsed.targetRevisionId,
            applicabilityScope: parsed.applicabilityScope,
          })
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
    evidenceListRequired: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/evidence-needs',
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, needQuery),
            scope = {
              organizationId: routeId(context.params, 'organizationId'),
              dataMode: parsed.dataMode,
            }
          const fixture = enterpriseEvidenceDemoFixture(parsed.fixtureId)
          const body = await needs.execute(
            await deps.currentActor.current(),
            scope,
            fixture.requirements,
          )
          return {
            status: 200,
            body: {
              items: body,
              dataMode: scope.dataMode,
              fixtureRevisionId: scope.dataMode === 'demo' ? fixture.fixtureRevisionId : null,
              syntheticDependency: scope.dataMode === 'demo',
              customerConnection: 'deferred',
            },
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      deps,
    ),
    evidencePublicObservations: defineRoute(
      {
        method: 'GET',
        route: `${base}/public-observations`,
        handle: async (context) => {
          const parsed = query(
            context.request,
            z
              .strictObject({
                revisionId: z.string().min(1).max(200),
                model: z.string().min(1).max(200),
                inputTokens: z.coerce.number().int().positive(),
                outputTokens: z.coerce.number().int().positive(),
                ttftLimitValue: z
                  .string()
                  .max(40)
                  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/)
                  .optional(),
                ttftLimitUnit: z.enum(['s', 'ms', 'us', 'ns']).optional(),
                itlLimitValue: z
                  .string()
                  .max(40)
                  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/)
                  .optional(),
                itlLimitUnit: z.enum(['s', 'ms', 'us', 'ns']).optional(),
              })
              .superRefine((value, issue) => {
                const limits = [
                  value.ttftLimitValue,
                  value.ttftLimitUnit,
                  value.itlLimitValue,
                  value.itlLimitUnit,
                ]
                if (
                  limits.some((field) => field !== undefined) &&
                  limits.some((field) => field === undefined)
                )
                  issue.addIssue({
                    code: 'custom',
                    message: 'TTFT·ITL의 값과 단위를 모두 명시해야 한다.',
                  })
              }),
          )
          const limits =
            parsed.ttftLimitValue !== undefined &&
            parsed.ttftLimitUnit !== undefined &&
            parsed.itlLimitValue !== undefined &&
            parsed.itlLimitUnit !== undefined
              ? {
                  ttft: { value: parsed.ttftLimitValue, unit: parsed.ttftLimitUnit },
                  itl: { value: parsed.itlLimitValue, unit: parsed.itlLimitUnit },
                }
              : undefined
          return {
            status: 200,
            body: await observations.execute(parsed.revisionId, parsed, limits),
            headers: { 'Cache-Control': 'public, max-age=3600' },
          }
        },
      },
      deps,
    ),
    evidencePublicReference: defineRoute(
      {
        method: 'GET',
        route: `${base}/public-references`,
        handle: async (context) => {
          const { purpose, ...request } = query(context.request, publicQuery)
          return {
            status: 200,
            body: await publicReview.execute(request, purpose),
            headers: { 'Cache-Control': 'public, max-age=3600' },
          }
        },
      },
      deps,
    ),
  }
}
