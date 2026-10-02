import { z } from 'zod'
import type { ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import { BILLING_FILE_FIELDS } from '@/application/platform/ports/billing-file-parser'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  PrepareBillingImport,
  type PreparedBillingImport,
} from '@/application/platform/use-cases/billing/prepare-billing-import'
import type {
  BillingApiConnector,
  BillingApiProvider,
  BillingConnectionRegistry,
} from '@/application/platform/ports/billing-connections'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { SyncBillingRecords } from '@/application/platform/use-cases/billing/sync-billing-records'
import {
  CreateBillingConnection,
  ListBillingConnections,
  UpdateBillingConnection,
  requireBillingConnection,
} from '@/application/platform/use-cases/billing/billing-connections'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { requireBillingImport } from '@/application/platform/use-cases/billing/billing-import-detail'
import {
  ListBillingImports,
  ReadBillingImport,
  RejectBillingImport,
} from '@/application/platform/use-cases/billing/read-billing-imports'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import {
  CreateBillingMapping,
  ListBillingMappings,
} from '@/application/platform/use-cases/billing/billing-mappings'
import {
  CreateActualPeriodMapping,
  GetBudgetActuals,
  ListActualPeriodMappings,
} from '@/application/platform/use-cases/billing/budget-actuals'
import { requireProject } from '@/application/platform/use-cases/projects/project-context'
import { actualsExportTable } from '@/application/mappers/actuals-export'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { exportFileName } from '@/infrastructure/export/file-name'
import {
  BillingCsvParser,
  MAX_BILLING_FILE_BYTES,
} from '@/infrastructure/import/billing-csv-parser'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteContext,
  type RouteHandler,
} from '@/infrastructure/http/route'

export type BillingApiRouteId =
  | 'M1'
  | 'M2'
  | 'M3'
  | 'M4'
  | 'M5'
  | 'M5L'
  | 'M6'
  | 'M7'
  | 'M8'
  | 'M9'
  | 'M10'
  | 'M11'
  | 'M11L'
  | 'M12'

export interface BillingApiDependencies extends MutationRouteDependencies<BillingTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: ByteHasher
  /** 청구 연결의 서버 등록부다. 없으면 등록한 연결이 없는 것으로 본다. */
  readonly billingRegistry?: BillingConnectionRegistry
  /** 공급업체별 비용·사용량 API 어댑터다. 없는 공급업체는 수집하지 않는다. */
  readonly billingConnectors?: Readonly<Partial<Record<BillingApiProvider, BillingApiConnector>>>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** 본문은 JSON 문자열로 감싼 CSV이므로, 파일 한도(2MiB)에 따옴표 이스케이프 여유를 더한다. */
const IMPORT_BODY_BYTES = MAX_BILLING_FILE_BYTES * 2 + 64 * 1024
const importBody = z.strictObject({
  provider: z.string().max(40),
  fileName: z.string().max(300),
  content: z.string(),
  columnMap: z.record(z.string().max(100), z.enum(BILLING_FILE_FIELDS)).optional(),
})
const cursorQuery = z.strictObject({
  cursor: z
    .string()
    .regex(/^[1-9][0-9]{0,5}$/)
    .transform(Number)
    .optional(),
})
const listQuery = z.strictObject({ cursor: z.string().max(200).optional() })
const confirmBody = z.strictObject({
  fileHash: z.string().max(64),
  expectedCurrentImportIds: z.array(z.string().regex(UUID)).max(1000),
  replace: z.boolean().optional(),
  selectedRows: z.array(z.number().int().positive()).max(5000).optional(),
})
const rejectBody = z.strictObject({ reason: z.string().max(500) })
const dimensions = z.array(z.string().max(40)).max(10)
const connectionBody = z.strictObject({
  alias: z.string().max(63),
  externalAccountId: z.string().max(200),
  allowedDimensions: dimensions.default([]),
})
const connectionPatch = z.strictObject({
  expectedVersion: z.number().int().positive(),
  enabled: z.boolean().optional(),
  allowedDimensions: dimensions.optional(),
})
/** 등록한 연결이 없는 등록부다. 서버 등록부를 주입하지 않은 시험과 배포에서 사용한다. */
const EMPTY_REGISTRY: BillingConnectionRegistry = {
  find: () => null,
  liveSyncAllowed: () => false,
}
/** 어댑터를 주입하지 않은 공급업체의 수집은 설정 없음으로 실패한다. */
const UNCONFIGURED: BillingApiConnector = {
  fetchPage: async () => {
    throw new SourceConnectorError(
      'SOURCE_NOT_CONFIGURED',
      '공급업체 비용 API 어댑터가 없다.',
      false,
    )
  },
}
const date = z.string().max(10)
const ACTUALS_FILE = 'ai-cost-actuals'
const mappingBody = z.strictObject({
  expectedMappingVersion: z.number().int().min(0),
  provider: z.string().max(40),
  externalAccountId: z.string().max(200),
  dimensionType: z.string().max(20),
  dimensionId: z.string().max(200),
  projectId: z.string().regex(UUID),
  validFrom: date,
  validUntil: date.nullable().optional(),
})
const periodBody = z.strictObject({
  baselineId: z.string().regex(UUID),
  expectedMappingId: z.string().regex(UUID).nullable().optional(),
  periods: z
    .array(z.strictObject({ periodId: z.string().max(40), start: date, end: date }))
    .max(20),
  costScope: z.strictObject({
    components: z.array(z.string().max(20)).max(4),
    coverage: z.string().max(20),
  }),
  conversionPolicy: z.strictObject({
    budgetAmounts: z.string().max(20),
    rate: z
      .strictObject({
        from: z.string().max(3),
        to: z.string().max(3),
        rate: z.string().max(30),
        asOf: date,
      })
      .nullable(),
  }),
})
const periodListQuery = z.strictObject({ baselineId: z.string().regex(UUID).optional() })
const actualsQuery = z.strictObject({
  baselineId: z.string().regex(UUID),
  periodMappingId: z.string().regex(UUID),
  costKind: z.string().max(40),
  format: z.enum(['csv', 'json']).optional(),
  expectedFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
})
const syncBody = z.strictObject({
  start: z.string().max(10),
  end: z.string().max(10),
  recordKind: z.enum(['cost', 'usage']),
  expectedVersion: z.number().int().positive(),
})

/**
 * 조직 실적 경로다(2C 7-3~7-8). M5는 CSV를 미리보기 배치로 등록하고(청구 관리 권한), M5L은 배치 목록, M6은 배치 상세와
 * 행을 cursor(마지막 행 번호) 다음부터 반환한다. M7은 배치를 확정해 현재 실적 포인터를 전환하고, M8은 반려한다. 또한 M9·M10은 외부 차원과 프로젝트의 매핑, M11·M11L은 예산 기간과
 * 달력 날짜의 대응, M12는 예산 대비 실적이다. 실적은 조직의 비공개 자료이므로 모든 응답은 캐시하지 않는다.
 */
export function createBillingApiRoutes(
  dependencies: BillingApiDependencies,
): Readonly<Record<BillingApiRouteId, RouteHandler>> {
  const importer = new PrepareBillingImport({ ...dependencies, parser: new BillingCsvParser() })
  const reader = new ReadBillingImport(dependencies.unitOfWork)
  const lister = new ListBillingImports(dependencies.unitOfWork)
  const confirmer = new ConfirmBillingImport(dependencies.unitOfWork)
  const rejecter = new RejectBillingImport(dependencies.unitOfWork)
  const registry = dependencies.billingRegistry ?? EMPTY_REGISTRY
  const connectionDeps = { unitOfWork: dependencies.unitOfWork, registry, ids: dependencies.ids }
  const createConnection = new CreateBillingConnection(connectionDeps)
  const listConnections = new ListBillingConnections(connectionDeps)
  const updateConnection = new UpdateBillingConnection(connectionDeps)
  const syncer = new SyncBillingRecords({
    ...connectionDeps,
    hasher: dependencies.hasher,
    connectors: {
      openai: UNCONFIGURED,
      anthropic: UNCONFIGURED,
      ...dependencies.billingConnectors,
    },
  })
  const listMappings = new ListBillingMappings(dependencies.unitOfWork)
  const createMapping = new CreateBillingMapping(dependencies)
  const createPeriods = new CreateActualPeriodMapping(dependencies)
  const listPeriods = new ListActualPeriodMappings(dependencies.unitOfWork)
  const actuals = new GetBudgetActuals(dependencies.unitOfWork, dependencies.hasher)
  const now = () => dependencies.requestNow?.() ?? new Date()
  const readContext = async (ctx: RouteContext): Promise<RequestContext> => {
    const actor = await dependencies.currentActor.current()
    if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
    if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    ctx.annotate({ actorId: actor.userId })
    return { actor, requestId: ctx.requestId, now: now() }
  }
  const query = <T extends z.ZodType>(ctx: RouteContext, schema: T): z.infer<T> => {
    const parsed = schema.safeParse(Object.fromEntries(new URL(ctx.request.url).searchParams))
    if (!parsed.success) throw new PlatformError('VALIDATION_FAILED', '조회 조건을 확인한다.')
    return parsed.data
  }
  const noStore = { 'Cache-Control': 'private, no-store' }

  return {
    M1: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/billing/connections',
        requires: ['database', 'auth'],
        handle: async (ctx) => ({
          status: 200,
          body: await listConnections.execute(await readContext(ctx), organizationParam(ctx)),
          headers: noStore,
        }),
      },
      dependencies,
    ),
    M2: defineMutationRoute<z.infer<typeof connectionBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/billing/connections',
        schema: connectionBody,
        authorizeReplay: (ctx) =>
          requireOrganization(txOf(ctx), ctx, organizationParam(ctx), 'billing.manage'),
        handle: async (ctx) => ({
          status: 201,
          body: await createConnection.execute(
            requestContext(ctx),
            organizationParam(ctx),
            ctx.body,
            ctx.transaction,
          ),
        }),
      },
      dependencies,
    ),
    M3: defineMutationRoute<z.infer<typeof connectionPatch>, BillingTransactionalPorts>(
      {
        method: 'PATCH',
        route: '/api/billing/connections/:connectionId',
        schema: connectionPatch,
        authorizeReplay: (ctx) =>
          requireBillingConnection(txOf(ctx), ctx, idParam(ctx, 'connectionId'), 'billing.manage'),
        handle: async (ctx) => {
          const { enabled, allowedDimensions, expectedVersion } = ctx.body
          return {
            status: 200,
            body: await updateConnection.execute(
              requestContext(ctx),
              idParam(ctx, 'connectionId'),
              {
                expectedVersion,
                ...(enabled === undefined ? {} : { enabled }),
                ...(allowedDimensions === undefined ? {} : { allowedDimensions }),
              },
              ctx.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    M4: defineMutationRoute<z.infer<typeof syncBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/billing/connections/:connectionId/sync',
        schema: syncBody,
        // 공급업체 요청을 트랜잭션 밖에서 기다리므로 공통 멱등 저장을 사용하지 않는다. 같은 원문은 수집 실행의 중복 키가
        // 기존 배치로 돌려준다.
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          const detail = await syncer.execute(
            requestContext(ctx),
            idParam(ctx, 'connectionId'),
            ctx.body,
          )
          return { status: detail.duplicate ? 200 : 201, body: detail }
        },
      },
      dependencies,
    ),
    M5: defineMutationRoute<z.infer<typeof importBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/billing/imports',
        schema: importBody,
        maxBodyBytes: IMPORT_BODY_BYTES,
        authorizeReplay: (ctx) =>
          requireOrganization(txOf(ctx), ctx, organizationParam(ctx), 'billing.manage'),
        prepare: (ctx) =>
          importer.prepare({
            organizationId: organizationParam(ctx),
            provider: ctx.body.provider,
            fileName: ctx.body.fileName,
            bytes: new TextEncoder().encode(ctx.body.content),
            ...(ctx.body.columnMap === undefined ? {} : { columnMap: ctx.body.columnMap }),
          }),
        handle: async (ctx) => {
          const detail = await importer.execute(
            requestContext(ctx),
            ctx.prepared as PreparedBillingImport,
            ctx.transaction,
          )
          return { status: detail.duplicate ? 200 : 201, body: detail }
        },
      },
      dependencies,
    ),
    M5L: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/billing/imports',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { cursor } = query(ctx, listQuery)
          return {
            status: 200,
            body: await lister.execute(await readContext(ctx), organizationParam(ctx), {
              cursor: cursor ?? null,
            }),
            headers: noStore,
          }
        },
      },
      dependencies,
    ),
    M6: defineRoute(
      {
        method: 'GET',
        route: '/api/billing/imports/:importId',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const importId = idParam(ctx, 'importId')
          const { cursor } = query(ctx, cursorQuery)
          return {
            status: 200,
            body: await reader.execute(await readContext(ctx), importId, {
              afterRow: cursor ?? null,
            }),
            headers: noStore,
          }
        },
      },
      dependencies,
    ),
    M7: defineMutationRoute<z.infer<typeof confirmBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/billing/imports/:importId/confirm',
        schema: confirmBody,
        authorizeReplay: (ctx) =>
          requireBillingImport(txOf(ctx), ctx, idParam(ctx, 'importId'), 'billing.manage'),
        handle: async (ctx) => {
          const { replace, selectedRows, ...rest } = ctx.body
          return {
            status: 200,
            body: await confirmer.execute(
              requestContext(ctx),
              idParam(ctx, 'importId'),
              {
                ...rest,
                ...(replace === undefined ? {} : { replace }),
                ...(selectedRows === undefined ? {} : { selectedRows }),
              },
              ctx.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    M8: defineMutationRoute<z.infer<typeof rejectBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/billing/imports/:importId/reject',
        schema: rejectBody,
        authorizeReplay: (ctx) =>
          requireBillingImport(txOf(ctx), ctx, idParam(ctx, 'importId'), 'billing.manage'),
        handle: async (ctx) => ({
          status: 200,
          body: await rejecter.execute(
            requestContext(ctx),
            idParam(ctx, 'importId'),
            ctx.body,
            ctx.transaction,
          ),
        }),
      },
      dependencies,
    ),
    M9: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/billing/mappings',
        requires: ['database', 'auth'],
        handle: async (ctx) => ({
          status: 200,
          body: await listMappings.execute(await readContext(ctx), organizationParam(ctx)),
          headers: noStore,
        }),
      },
      dependencies,
    ),
    M10: defineMutationRoute<z.infer<typeof mappingBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/billing/mappings',
        schema: mappingBody,
        authorizeReplay: (ctx) =>
          requireOrganization(txOf(ctx), ctx, organizationParam(ctx), 'billing.manage'),
        handle: async (ctx) => ({
          status: 201,
          body: await createMapping.execute(
            requestContext(ctx),
            organizationParam(ctx),
            ctx.body,
            ctx.transaction,
          ),
        }),
      },
      dependencies,
    ),
    M11: defineMutationRoute<z.infer<typeof periodBody>, BillingTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/projects/:projectId/actual-periods',
        schema: periodBody,
        authorizeReplay: (ctx) =>
          requireProject(txOf(ctx), ctx, idParam(ctx, 'projectId'), 'actuals.periods_create'),
        handle: async (ctx) => {
          const { expectedMappingId, ...rest } = ctx.body
          return {
            status: 201,
            body: await createPeriods.execute(
              requestContext(ctx),
              idParam(ctx, 'projectId'),
              { ...rest, ...(expectedMappingId === undefined ? {} : { expectedMappingId }) },
              ctx.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    M11L: defineRoute(
      {
        method: 'GET',
        route: '/api/projects/:projectId/actual-periods',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { baselineId } = query(ctx, periodListQuery)
          return {
            status: 200,
            body: await listPeriods.execute(
              await readContext(ctx),
              idParam(ctx, 'projectId'),
              baselineId?.toLowerCase() ?? null,
            ),
            headers: noStore,
          }
        },
      },
      dependencies,
    ),
    M12: defineRoute(
      {
        method: 'GET',
        route: '/api/projects/:projectId/actuals',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { baselineId, periodMappingId, costKind, format, expectedFingerprint } = query(
            ctx,
            actualsQuery,
          )
          const summary = await actuals.execute(await readContext(ctx), idParam(ctx, 'projectId'), {
            baselineId: baselineId.toLowerCase(),
            periodMappingId: periodMappingId.toLowerCase(),
            costKind,
          })
          if (format === undefined) return { status: 200, body: summary, headers: noStore }
          if (expectedFingerprint === undefined)
            throw new PlatformError('ACTUALS_EXPORT_PRECONDITION_REQUIRED')
          if (expectedFingerprint !== summary.dataFingerprint)
            throw new PlatformError('ACTUALS_DATA_CHANGED')
          // 내려받기 파일은 화면과 같은 DTO를 직렬화한다. CSV의 수식 보호는 CSV 어댑터가 적용한다.
          const file =
            format === 'csv'
              ? new CsvResultExporter().exportTable(actualsExportTable(summary), ACTUALS_FILE)
              : {
                  fileName: exportFileName(ACTUALS_FILE, 'json'),
                  mimeType: 'application/json;charset=utf-8',
                  content: JSON.stringify(summary, null, 2),
                }
          return {
            status: 200,
            body: null,
            content: file.content,
            headers: {
              ...noStore,
              'Content-Type': file.mimeType,
              'Content-Disposition': `attachment; filename="${file.fileName}"`,
            },
          }
        },
      },
      dependencies,
    ),
  }
}

/** 경로의 ID는 UUID여야 하고, 형식이 틀리면 존재를 알리지 않도록 404로 응답한다. */
function idParam(ctx: Pick<RouteContext, 'params'>, name: string): string {
  const value = ctx.params[name]
  if (typeof value !== 'string' || !UUID.test(value)) throw new PlatformError('NOT_FOUND')
  return value.toLowerCase()
}

function organizationParam(ctx: Pick<RouteContext, 'params'>): string {
  return idParam(ctx, 'organizationId')
}

function requestContext<T>(ctx: MutationContext<T, BillingTransactionalPorts>): RequestContext {
  return { actor: ctx.actor, requestId: ctx.requestId, now: ctx.now }
}

function txOf<T>(ctx: MutationContext<T, BillingTransactionalPorts>): BillingTransactionalPorts {
  if (!ctx.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}
