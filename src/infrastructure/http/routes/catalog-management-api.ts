import 'server-only'
import { z } from 'zod'
import type { ByteHasher, Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EvidenceStore } from '@/application/platform/ports/evidence-store'
import type { ReferenceFileParser } from '@/application/platform/ports/reference-file-parser'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  ImpactEstimator,
  ReleaseCompiler,
} from '@/application/platform/ports/release-compiler'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  ImportReferenceFile,
  type PreparedReferenceFile,
} from '@/application/platform/use-cases/catalog/import-reference-file'
import { IngestionQueries } from '@/application/platform/use-cases/catalog/ingestion-queries'
import { ScheduledCheckQueries } from '@/application/platform/use-cases/catalog/scheduled-check-queries'
import type { ScheduledCheckStore } from '@/application/platform/ports/scheduled-checks'
import { ReadEvidence } from '@/application/platform/use-cases/catalog/read-evidence'
import { AppendChangeSetRevision } from '@/application/platform/use-cases/publication/append-change-set-revision'
import {
  ApproveChangeSet,
  requirePublisher,
} from '@/application/platform/use-cases/publication/approve-change-set'
import {
  CatalogQueries,
  requireCatalogManager,
} from '@/application/platform/use-cases/publication/catalog-queries'
import {
  requireCatalogEditor,
  requireChangeSet,
} from '@/application/platform/use-cases/publication/change-set-support'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import {
  PublishCatalogRelease,
  type PreparedPublication,
} from '@/application/platform/use-cases/publication/publish-catalog-release'
import { RejectChangeSet } from '@/application/platform/use-cases/publication/reject-change-set'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import {
  ValidateChangeSet,
  type PreparedValidation,
} from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import type { Actor } from '@/domain/platform/access/authorize'
import { PRICE_DIMENSIONS, type ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { catalogModelSchemaV3 } from '@/infrastructure/reference-data/catalog-schema'
import { identifier } from '@/infrastructure/reference-data/value-schema'
import { priceRevisionSchema } from '@/infrastructure/reference-data/price-selection-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDefinition,
  type MutationRouteDependencies,
  type RouteContext,
  type RouteHandler,
  type RouteResult,
} from '@/infrastructure/http/route'

export type CatalogManagementRouteId =
  | 'P4'
  | 'P5'
  | 'P6'
  | 'P7'
  | 'P8'
  | 'P9'
  | 'P10'
  | 'P11'
  | 'P12'
  | 'P13'
  | 'P17'
  | 'P18'
  | 'P19'
  | 'I1'
  | 'I3'
  | 'I4'
  | 'I7'

export interface CatalogManagementDependencies extends MutationRouteDependencies<CatalogTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher & ByteHasher
  readonly compiler: ReleaseCompiler
  readonly estimator: ImpactEstimator
  readonly evidence: EvidenceStore
  readonly fileParser: ReferenceFileParser
  /** 수집 가능 여부(I1)를 판단하는 커넥터 목록이다. 없으면 모든 출처를 수집할 수 없는 것으로 표시한다. */
  readonly connectors?: SourceConnectorResolver
  /** 예약 확인 결과(I7)의 저장소다(2D 7-4). 없으면 I7이 503이다. */
  readonly scheduledChecks?: ScheduledCheckStore
  /** 작성자와 승인자의 분리(D1)다. 2026-09-29 결정의 기본값은 false다. */
  readonly requireSeparateApprover: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RELEASE_ID = /^[a-z0-9][a-z0-9-]{0,199}$/
/** 수동 가격 파일(2MiB)을 JSON 문자열로 감싼 본문의 상한이다. 이스케이프로 늘어나는 크기를 포함한다. */
const IMPORT_BODY_BYTES = 5 * 1024 * 1024
const CHANGE_BODY_BYTES = 2 * 1024 * 1024

const text = (max: number) => z.string().max(max)
const releaseId = z.string().regex(RELEASE_ID)
const scopeFields = {
  scope: z.enum(['public', 'organization']),
  organizationId: z.uuid().optional(),
}
const priceValue = z.strictObject({
  modelId: text(200).nullable(),
  optionId: text(200),
  provider: text(200),
  channel: text(200),
  region: text(200).nullable(),
  dimension: z.enum(PRICE_DIMENSIONS),
  unitQuantity: text(40),
  rate: text(40),
  currency: text(3),
  conditions: z.record(z.string(), z.unknown()),
  effectiveFrom: text(10).nullable(),
  effectiveUntil: text(10).nullable(),
  effectiveDateStatus: z.enum(['confirmed', 'unknown']),
  conversionFxRevisionId: z.null(),
})
const changeInput = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('candidate'),
    candidateId: z.uuid(),
    override: priceValue.optional(),
    reason: text(500).optional(),
  }),
  z.strictObject({ kind: z.literal('remove'), logicalKey: text(200), reason: text(500) }),
  z.strictObject({
    kind: z.literal('upsert_model'),
    candidateId: z.uuid(),
    model: catalogModelSchemaV3,
    providerMappings: z
      .array(
        z.strictObject({
          candidateId: z.uuid(),
          providerModelId: text(200),
          channel: text(200),
          region: text(200).nullable(),
        }),
      )
      .min(1)
      .max(1_000)
      .optional(),
    reason: text(500).optional(),
  }),
  z.strictObject({
    kind: z.literal('upsert_api_option'),
    candidateId: z.uuid(),
    reason: text(500).optional(),
    option: z.strictObject({
      id: identifier,
      name: text(200),
      modelId: identifier,
      provider: text(200),
      channel: text(200),
      region: text(200).nullable(),
      market: priceRevisionSchema.shape.market,
    }),
  }),
])
const changes = z.array(changeInput).min(1).max(1_000)
const schemas = {
  create: z.strictObject({
    ...scopeFields,
    baseReleaseId: releaseId,
    note: text(500).optional(),
    contractPolicy: z.enum(['contract_required', 'contract_then_public']).optional(),
    inheritContractReleaseId: releaseId.optional(),
    changes,
  }),
  revision: z.strictObject({ expectedRevisionId: z.uuid(), changes }),
  command: z.strictObject({ expectedRevisionId: z.uuid() }),
  approve: z.strictObject({
    expectedRevisionId: z.uuid(),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
    validationHash: z.string().regex(/^[a-f0-9]{64}$/),
    acknowledgedWarnings: z.array(text(260)).max(3_000),
    comment: text(500).optional(),
  }),
  reject: z.strictObject({ expectedRevisionId: z.uuid(), reason: text(500) }),
  publish: z.strictObject({
    expectedRevisionId: z.uuid(),
    expectedCurrentReleaseId: releaseId.nullable(),
  }),
  withdraw: z.strictObject({
    ...scopeFields,
    replacementReleaseId: releaseId,
    reason: text(500),
  }),
  import: z.strictObject({
    sourceId: z.uuid(),
    format: z.enum(['csv', 'json']),
    fileName: text(255),
    content: z.string().max(3 * 1024 * 1024),
  }),
}
const queries = {
  scope: z.strictObject({ ...scopeFields, cursor: text(400).optional() }),
  changeSets: z.strictObject({
    ...scopeFields,
    status: z.enum(['draft', 'in_review', 'approved', 'rejected', 'published']).optional(),
    cursor: text(400).optional(),
  }),
}

function scopeOf(value: {
  readonly scope: string
  readonly organizationId?: string
}): ReferenceScope {
  if (value.scope === 'public') {
    if (value.organizationId !== undefined)
      throw new PlatformError('VALIDATION_FAILED', '공개 범위에는 조직 ID를 지정하지 않는다.')
    return { kind: 'public' }
  }
  if (value.organizationId === undefined)
    throw new PlatformError('VALIDATION_FAILED', '조직 범위에는 조직 ID가 필요하다.')
  return { kind: 'organization', organizationId: value.organizationId.toLowerCase() }
}
function param(ctx: RouteContext, name: string, pattern: RegExp = UUID): string {
  const value = ctx.params[name]
  if (typeof value !== 'string' || !pattern.test(value)) throw new PlatformError('NOT_FOUND')
  return pattern === UUID ? value.toLowerCase() : value
}
function query<T>(ctx: RouteContext, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(Object.fromEntries(new URL(ctx.request.url).searchParams))
  if (!parsed.success) throw new PlatformError('VALIDATION_FAILED', '조회 조건을 확인한다.')
  return parsed.data
}
const contextOf = (ctx: { actor: Actor; requestId: string; now: Date }): RequestContext => ({
  actor: ctx.actor,
  requestId: ctx.requestId,
  now: ctx.now,
})
function txOf<T>(ctx: MutationContext<T, CatalogTransactionalPorts>): CatalogTransactionalPorts {
  if (ctx.transaction === null) throw new PlatformError('INTEGRITY_VIOLATION')
  return ctx.transaction
}

/**
 * 가격 관리·근거·수동 입력 API(P4~P13, P17~P19, I1, I3, I4)를 유스케이스에 연결한다. 쓰기 요청은 멱등 키를 요구하고,
 * 재전송할 때도 현재 권한을 다시 확인한다. 응답은 공개 캐시에 저장하지 않는다(no-store).
 */
export function createCatalogManagementRoutes(
  dependencies: CatalogManagementDependencies,
): Readonly<Record<CatalogManagementRouteId, RouteHandler>> {
  const uow = dependencies.unitOfWork
  const catalog = new CatalogQueries(uow)
  const ingestion = new IngestionQueries(uow, dependencies.connectors)
  const scheduledChecks = new ScheduledCheckQueries(dependencies.scheduledChecks)
  const evidence = new ReadEvidence({ evidence: dependencies.evidence, unitOfWork: uow })
  const create = new CreateChangeSet(dependencies)
  const append = new AppendChangeSetRevision(dependencies)
  const validate = new ValidateChangeSet(dependencies)
  const submit = new SubmitChangeSet(dependencies)
  const approve = new ApproveChangeSet(dependencies)
  const reject = new RejectChangeSet(dependencies)
  const publish = new PublishCatalogRelease(dependencies)
  const withdraw = new WithdrawCatalogRelease(dependencies)
  const importer = new ImportReferenceFile({ ...dependencies, parser: dependencies.fileParser })

  const now = () => dependencies.requestNow?.() ?? new Date()
  /** 로그인 사용자만 읽는 조회다. anonymous이면 로그인하지 않은 사용자도 허용한다. */
  const get = (
    route: string,
    work: (context: RequestContext, ctx: RouteContext) => Promise<RouteResult>,
    anonymous = false,
  ) =>
    defineRoute(
      {
        method: 'GET',
        route,
        requires: anonymous ? ['database'] : ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await dependencies.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user' && !anonymous) throw new PlatformError('UNAUTHENTICATED')
          if (actor.kind === 'user') ctx.annotate({ actorId: actor.userId })
          return work({ actor, requestId: ctx.requestId, now: now() }, ctx)
        },
      },
      dependencies,
    )
  const mutate = <T>(definition: MutationRouteDefinition<T, CatalogTransactionalPorts>) =>
    defineMutationRoute(definition, dependencies)
  /** 변경 세트 경로의 재전송 권한이다. 발행 권한이 필요한 동작은 발행 권한도 확인한다. */
  const changeSetReplay =
    (publisherOnly: boolean) =>
    async <T>(ctx: MutationContext<T, CatalogTransactionalPorts>) => {
      const header = await requireChangeSet(
        txOf(ctx),
        contextOf(ctx),
        param(ctx, 'changeSetId'),
        false,
      )
      if (publisherOnly) requirePublisher(contextOf(ctx), header)
      return header
    }
  const changeSetPath = (suffix: string) => `/api/catalog/change-sets/:changeSetId${suffix}`

  return {
    P4: get('/api/catalog/change-sets', async (context, ctx) => {
      const value = query(ctx, queries.changeSets)
      return {
        status: 200,
        body: await catalog.listChangeSets(context, {
          scope: scopeOf(value),
          ...(value.status === undefined ? {} : { status: value.status }),
          ...(value.cursor === undefined ? {} : { cursor: value.cursor }),
        }),
      }
    }),
    P5: mutate({
      method: 'POST',
      route: '/api/catalog/change-sets',
      schema: schemas.create,
      maxBodyBytes: CHANGE_BODY_BYTES,
      authorizeReplay: async (ctx) => requireCatalogEditor(contextOf(ctx), scopeOf(ctx.body)),
      handle: async (ctx) => {
        const body = ctx.body
        return {
          status: 201,
          body: await create.execute(
            contextOf(ctx),
            {
              scope: scopeOf(body),
              baseReleaseId: body.baseReleaseId,
              changes: body.changes as readonly ChangeInput[],
              ...(body.note === undefined ? {} : { note: body.note }),
              ...(body.contractPolicy === undefined ? {} : { contractPolicy: body.contractPolicy }),
              ...(body.inheritContractReleaseId === undefined
                ? {}
                : { inheritContractReleaseId: body.inheritContractReleaseId }),
            },
            ctx.transaction,
          ),
        }
      },
    }),
    P6: get(changeSetPath(''), async (context, ctx) => ({
      status: 200,
      body: await catalog.getChangeSet(context, param(ctx, 'changeSetId')),
    })),
    P7: mutate({
      method: 'POST',
      route: changeSetPath('/revisions'),
      schema: schemas.revision,
      maxBodyBytes: CHANGE_BODY_BYTES,
      authorizeReplay: changeSetReplay(false),
      handle: async (ctx) => {
        const result = await append.execute(
          contextOf(ctx),
          {
            changeSetId: param(ctx, 'changeSetId'),
            expectedRevisionId: ctx.body.expectedRevisionId,
            changes: ctx.body.changes as readonly ChangeInput[],
          },
          ctx.transaction,
        )
        return { status: result.unchanged ? 200 : 201, body: result }
      },
    }),
    P8: mutate({
      method: 'POST',
      route: changeSetPath('/validate'),
      schema: schemas.command,
      authorizeReplay: changeSetReplay(false),
      prepare: (ctx) =>
        validate.prepare(contextOf(ctx), {
          changeSetId: param(ctx, 'changeSetId'),
          expectedRevisionId: ctx.body.expectedRevisionId,
        }),
      handle: async (ctx) => ({
        status: 200,
        body: await validate.execute(
          contextOf(ctx),
          ctx.prepared as PreparedValidation,
          ctx.transaction,
        ),
      }),
    }),
    P9: mutate({
      method: 'POST',
      route: changeSetPath('/submit'),
      schema: schemas.command,
      authorizeReplay: changeSetReplay(false),
      handle: async (ctx) => ({
        status: 200,
        body: await submit.execute(
          contextOf(ctx),
          {
            changeSetId: param(ctx, 'changeSetId'),
            expectedRevisionId: ctx.body.expectedRevisionId,
          },
          ctx.transaction,
        ),
      }),
    }),
    P10: mutate({
      method: 'POST',
      route: changeSetPath('/approve'),
      schema: schemas.approve,
      authorizeReplay: changeSetReplay(true),
      handle: async (ctx) => ({
        status: 200,
        body: await approve.execute(
          contextOf(ctx),
          { ...ctx.body, changeSetId: param(ctx, 'changeSetId') },
          ctx.transaction,
        ),
      }),
    }),
    P11: mutate({
      method: 'POST',
      route: changeSetPath('/reject'),
      schema: schemas.reject,
      authorizeReplay: changeSetReplay(true),
      handle: async (ctx) => ({
        status: 200,
        body: await reject.execute(
          contextOf(ctx),
          { ...ctx.body, changeSetId: param(ctx, 'changeSetId') },
          ctx.transaction,
        ),
      }),
    }),
    P12: mutate({
      method: 'POST',
      route: changeSetPath('/publish'),
      schema: schemas.publish,
      authorizeReplay: changeSetReplay(true),
      prepare: (ctx) =>
        publish.prepare(contextOf(ctx), {
          ...ctx.body,
          changeSetId: param(ctx, 'changeSetId'),
        }),
      handle: async (ctx) => {
        const result = await publish.execute(
          contextOf(ctx),
          ctx.prepared as PreparedPublication,
          ctx.transaction,
        )
        return { status: result.replayed ? 200 : 201, body: result }
      },
    }),
    P13: mutate({
      method: 'POST',
      route: '/api/catalog/releases/:releaseId/withdraw',
      schema: schemas.withdraw,
      authorizeReplay: async (ctx) => {
        const scope = scopeOf(ctx.body)
        requireCatalogManager(contextOf(ctx), scope)
      },
      handle: async (ctx) => ({
        status: 200,
        body: await withdraw.execute(
          contextOf(ctx),
          {
            scope: scopeOf(ctx.body),
            releaseId: param(ctx, 'releaseId', RELEASE_ID),
            replacementReleaseId: ctx.body.replacementReleaseId,
            reason: ctx.body.reason,
          },
          ctx.transaction,
        ),
      }),
    }),
    P17: get(
      '/api/catalog/evidence/:evidenceId/summary',
      async (context, ctx) => ({
        status: 200,
        body: await evidence.summary(context, param(ctx, 'evidenceId')),
      }),
      true,
    ),
    P18: get(
      '/api/catalog/evidence/:evidenceId/file',
      async (context, ctx) => {
        const file = await evidence.file(context, param(ctx, 'evidenceId'))
        return {
          status: 200,
          body: null,
          content: file.bytes,
          headers: {
            'Content-Type': file.contentType,
            'Content-Disposition': `attachment; filename="${file.fileName}"`,
            'X-Content-Type-Options': 'nosniff',
          },
        }
      },
      true,
    ),
    P19: get('/api/catalog/audit', async (context, ctx) => {
      const value = query(ctx, queries.scope)
      return {
        status: 200,
        body: await catalog.readAudit(context, {
          scope: scopeOf(value),
          ...(value.cursor === undefined ? {} : { cursor: value.cursor }),
        }),
      }
    }),
    I1: get('/api/ingestion/sources', async (context, ctx) => ({
      status: 200,
      body: await ingestion.listSources(context, scopeOf(query(ctx, queries.scope))),
    })),
    I3: mutate({
      method: 'POST',
      route: '/api/ingestion/imports',
      schema: schemas.import,
      maxBodyBytes: IMPORT_BODY_BYTES,
      authorizeReplay: async (ctx) => {
        const source = await txOf(ctx).ingestion.findSource(ctx.body.sourceId)
        if (source === null) throw new PlatformError('NOT_FOUND')
        requireCatalogEditor(contextOf(ctx), source.scope)
      },
      prepare: (ctx) =>
        importer.prepare({
          sourceId: ctx.body.sourceId,
          format: ctx.body.format,
          fileName: ctx.body.fileName,
          bytes: new TextEncoder().encode(ctx.body.content),
        }),
      handle: async (ctx) => {
        const result = await importer.execute(
          contextOf(ctx),
          ctx.prepared as PreparedReferenceFile,
          ctx.transaction,
        )
        return { status: result.duplicate ? 200 : 201, body: result }
      },
    }),
    I4: get('/api/ingestion/runs/:runId', async (context, ctx) => ({
      status: 200,
      body: await ingestion.getRun(context, param(ctx, 'runId')),
    })),
    I7: get('/api/ingestion/checks', async (context) => ({
      status: 200,
      body: await scheduledChecks.latest(context),
      headers: { 'Cache-Control': 'no-store' },
    })),
  }
}
