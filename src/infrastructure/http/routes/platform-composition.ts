import { createBillingConfirmationSignals } from '@/infrastructure/db/billing-confirmation-signals'
import { RunReferenceDataPipeline } from '@/application/reference-data/run-reference-data-pipeline'
import { PublishDataManifest } from '@/application/reference-data/publish-data-manifest'
import { DbPublishedManifestStore } from '@/infrastructure/db/repositories/published-manifest-store'
import { DbPublicManifestAssets } from '@/infrastructure/db/repositories/public-manifest-assets'
import { createReferenceDataRoutes } from './reference-data-api'
import { defineRoute } from '@/infrastructure/http/route'
import { ExecuteSourceRun } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { ResumeSourceRun } from '@/application/platform/use-cases/ingestion/ingestion-runs'
import { readLocalReferenceManifest } from '@/infrastructure/reference-data/local-reference-manifest'
import 'server-only'
import type {
  BillingTransactionalPorts,
  FxTransactionalPorts,
  IdentityTransactionalPorts,
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import type { NextRouteHandler, RouteHandler } from '@/infrastructure/http/route'
import { CryptoIdGenerator, SystemClock } from '@/infrastructure/system/system-services'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import { DbPublishedBenchmarkReader } from '@/infrastructure/db/repositories/published-benchmark-reader'
import { DbPublishedPriceReader } from '@/infrastructure/db/repositories/published-price-reader'
import { DbScheduledCheckStore } from '@/infrastructure/db/repositories/scheduled-check-store'
import {
  CheckModelPerformanceSource,
  RunAggregatorCrossCheck,
} from '@/application/platform/use-cases/ingestion/scheduled-checks'
import type { ScheduledCheck } from '@/application/platform/ports/scheduled-checks'
import { EpochBenchmarkConnector } from '@/infrastructure/ingestion/epoch/connector'
import {
  createAggregatorFeeds,
  INGESTION_GROUP_SCHEDULES,
  sourceGroupOf,
} from '@/infrastructure/ingestion/scheduled-groups'
import {
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
  loadLatestModelPerformanceDocument,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import type { IngestionGroupSettings } from './ingestion-api'
import { createBenchmarkRoutes, type BenchmarkRouteId } from './benchmarks-api'
import { EnvBillingConnectionRegistry } from '@/infrastructure/billing/connection-registry'
import { OpenAiBillingConnector } from '@/infrastructure/billing/openai-billing-connector'
import { AnthropicBillingConnector } from '@/infrastructure/billing/anthropic-billing-connector'
import {
  createBillingApiRoutes,
  type BillingApiDependencies,
  type BillingApiRouteId,
} from './billing-api'
import { createIngestionRoutes, type IngestionRouteId } from './ingestion-api'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import {
  createProjectApiRoutes,
  type ProjectApiRouteId,
  type ProjectApiDependencies,
} from './project-api'
import { createBudgetApiRoutes, type BudgetApiRouteId } from './budget-api'
import {
  createExchangeRateApiRoutes,
  type ExchangeRateApiDependencies,
  type ExchangeRateApiRouteId,
} from './exchange-rate-api'
import { createPublicLinkApiRoutes, type PublicLinkRouteId } from './public-link-api'
import { CryptoTokenGenerator } from '@/infrastructure/system/crypto-token-generator'
import { createImportApiRoute } from './import-api'
import { createOrganizationApiRoutes, type OrganizationApiRouteId } from './organization-api'
import { createPlatformRoleApiRoutes, type PlatformRoleRouteId } from './platform-role-api'
import { createPublishedCatalogRoutes } from './published-catalog'
import {
  createCatalogManagementRoutes,
  type CatalogManagementRouteId,
} from './catalog-management-api'
import {
  DbEvidenceStore,
  UnavailableEvidenceStore,
} from '@/infrastructure/db/repositories/db-evidence-store'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { createModelPerformanceManagementRoutes } from './model-performance-management-api'
import { CandidateModelPerformanceCompiler } from '@/infrastructure/publication/model-performance-compiler'
import { createModelPerformanceReadRoutes } from './model-performance-api'
import { ModelPerformanceReview } from '@/application/platform/use-cases/model-performance/review-model-performance'
import { createModelSourceHealthRoute } from './model-source-health-api'

let publishedCatalogRoutes: ReturnType<typeof createPublishedCatalogRoutes> | null = null
export function publishedCatalogRoute(
  id: 'P1' | 'P2' | 'P14' | 'P15' | 'P16' | 'P17' | 'P18',
): NextRouteHandler {
  return (request, context) => {
    publishedCatalogRoutes ??= createPublishedCatalogRoutes(
      getServerContainer(),
      identityDependencies(),
    )
    return publishedCatalogRoutes[id](request, context)
  }
}

let routes: ReturnType<typeof createOrganizationApiRoutes> | null = null
let roleRoutes: ReturnType<typeof createPlatformRoleApiRoutes> | null = null
export function platformRoleRoute(id: PlatformRoleRouteId): NextRouteHandler {
  return (request, context) => {
    roleRoutes ??= createPlatformRoleApiRoutes(identityDependencies())
    return roleRoutes[id](request, context)
  }
}
let projectRoutes: ReturnType<typeof createProjectApiRoutes> | null = null
let budgetRoutes: ReturnType<typeof createBudgetApiRoutes> | null = null
let publicLinkRoutes: ReturnType<typeof createPublicLinkApiRoutes> | null = null
let imports: RouteHandler | null = null
export function importRoute(): NextRouteHandler {
  return (request, context) => {
    imports ??= createImportApiRoute(projectDependencies())
    return imports(request, context)
  }
}
export function publicLinkRoute(id: PublicLinkRouteId): NextRouteHandler {
  return (request, context) => {
    publicLinkRoutes ??= createPublicLinkApiRoutes({
      ...projectDependencies(),
      tokens: new CryptoTokenGenerator(),
    })
    return publicLinkRoutes[id](request, context)
  }
}

let billingRoutes: ReturnType<typeof createBillingApiRoutes> | null = null
/** 조직 실적 경로(M1~M12, 2C 7)다. 쓰기 경로는 프로젝트 경로와 같은 멱등 저장소를 사용한다. */
export function billingRoute(id: BillingApiRouteId): NextRouteHandler {
  return (request, context) => {
    billingRoutes ??= createBillingApiRoutes(billingDependencies())
    return billingRoutes[id](request, context)
  }
}

function billingDependencies(): BillingApiDependencies {
  const container = getServerContainer()
  const registry = new EnvBillingConnectionRegistry(process.env)
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<BillingTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db, createBillingConfirmationSignals)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  const hasher = new NodeSha256Hasher()
  return {
    ...container.routes,
    ...container.identity(unitOfWork),
    unitOfWork,
    requestNow: () => new Date(),
    ids: new CryptoIdGenerator(),
    hasher,
    billingRegistry: registry,
    billingConnectors: {
      openai: new OpenAiBillingConnector({ credential: (alias) => registry.credential(alias) }),
      anthropic: new AnthropicBillingConnector({
        credential: (alias) => registry.credential(alias),
      }),
    },
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}

let exchangeRateRoutes: ReturnType<typeof createExchangeRateApiRoutes> | null = null
/** 환율 조회와 조직 환율 정책 경로(L1~L4, 2C 6-3)다. 쓰기 경로는 프로젝트 경로와 같은 멱등 저장소를 사용한다. */
export function exchangeRateRoute(id: ExchangeRateApiRouteId): NextRouteHandler {
  return (request, context) => {
    exchangeRateRoutes ??= createExchangeRateApiRoutes(exchangeRateDependencies())
    return exchangeRateRoutes[id](request, context)
  }
}

export function budgetRoute(id: BudgetApiRouteId): NextRouteHandler {
  return (request, context) => {
    budgetRoutes ??= createBudgetApiRoutes(projectDependencies())
    return budgetRoutes[id](request, context)
  }
}

export function projectRoute(id: ProjectApiRouteId): NextRouteHandler {
  return (request, context) => {
    projectRoutes ??= buildProjectRoutes()
    return projectRoutes[id](request, context)
  }
}

function buildProjectRoutes(): ReturnType<typeof createProjectApiRoutes> {
  return createProjectApiRoutes(projectDependencies())
}

function exchangeRateDependencies(): ExchangeRateApiDependencies {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<FxTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  const hasher = new NodeSha256Hasher()
  return {
    ...container.routes,
    ...container.identity(unitOfWork),
    unitOfWork,
    requestNow: () => new Date(),
    ids: new CryptoIdGenerator(),
    hasher,
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}

function projectDependencies(): ProjectApiDependencies {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<ProjectTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  const hasher = new NodeSha256Hasher()
  return {
    ...container.routes,
    ...container.identity(unitOfWork),
    unitOfWork,
    requestNow: () => new Date(),
    ids: new CryptoIdGenerator(),
    hasher,
    parser: new ScenarioInputParserAdapter(),
    timer: { nowMs: () => performance.now() },
    commitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    ...container.hardware,
    csv: new CsvResultExporter(),
    json: new JsonResultExporter(),
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}

/** Next.js 경로 파일은 요청 때 서버 구성을 조립하고, 이후 같은 함수 인스턴스에서 재사용한다. */
export function platformRoute(id: OrganizationApiRouteId): NextRouteHandler {
  return (request, context) => {
    routes ??= buildRoutes()
    return routes[id](request, context)
  }
}

function buildRoutes(): ReturnType<typeof createOrganizationApiRoutes> {
  return createOrganizationApiRoutes(identityDependencies())
}

function identityDependencies() {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<IdentityTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  const identity = container.identity(unitOfWork)
  return {
    ...container.routes,
    requestNow: () => new Date(),
    ...identity,
    ids: new CryptoIdGenerator(),
    platformAdminEmails: container.config.platformAdminEmails,
    unitOfWork,
    ...(database.ok
      ? {
          idempotency: {
            store: new DrizzleIdempotencyStore(database.db),
            unitOfWork,
            hasher: new NodeSha256Hasher(),
          },
        }
      : {}),
  }
}

let catalogRoutes: ReturnType<typeof createCatalogManagementRoutes> | null = null
let sourceHealth: RouteHandler | null = null
export function modelSourceHealthRoute(): NextRouteHandler {
  return (request, context) => {
    sourceHealth ??= createModelSourceHealthRoute(catalogDependencies())
    return sourceHealth(request, context)
  }
}
let modelPerformanceReadRoutes: ReturnType<typeof createModelPerformanceReadRoutes> | null = null
export function modelPerformanceReadRoute(
  id: keyof ReturnType<typeof createModelPerformanceReadRoutes>,
): NextRouteHandler {
  return (request, context) => {
    if (modelPerformanceReadRoutes === null) {
      const deps = catalogDependencies()
      modelPerformanceReadRoutes = createModelPerformanceReadRoutes({
        ...deps,
        review: new ModelPerformanceReview({
          ...deps,
          compiler: new CandidateModelPerformanceCompiler(),
        }),
      })
    }
    return modelPerformanceReadRoutes[id](request, context)
  }
}
let modelPerformanceManagementRoutes: ReturnType<
  typeof createModelPerformanceManagementRoutes
> | null = null
export function modelPerformanceManagementRoute(
  id: keyof ReturnType<typeof createModelPerformanceManagementRoutes>,
): NextRouteHandler {
  return (request, context) => {
    modelPerformanceManagementRoutes ??= createModelPerformanceManagementRoutes({
      ...catalogDependencies(),
      compiler: new CandidateModelPerformanceCompiler(),
    })
    return modelPerformanceManagementRoutes[id](request, context)
  }
}
/** 가격 관리·근거·수동 입력 경로(P4~P13, P17~P19, I1, I3, I4)의 구성이다. */
export function catalogManagementRoute(id: CatalogManagementRouteId): NextRouteHandler {
  return (request, context) => {
    catalogRoutes ??= createCatalogManagementRoutes(catalogDependencies())
    return catalogRoutes[id](request, context)
  }
}

let benchmarkRoutes: ReturnType<typeof createBenchmarkRoutes> | null = null
/** 발행 성능 곡선의 조회·선택·스냅숏 경로(K1~K4)와 GPU 가격 목록 경로(K5)의 구성이다. DB가 없으면 경로가 503을 반환한다. */
export function benchmarkRoute(id: BenchmarkRouteId): NextRouteHandler {
  return (request, context) => {
    if (benchmarkRoutes === null) {
      const container = getServerContainer()
      const database = getDatabase(container.config)
      benchmarkRoutes = createBenchmarkRoutes({
        routes: container.routes,
        snapshots: container.releaseBenchmarks ?? { document: unavailable },
        gpuPrices: container.releaseGpuPrices ?? { document: unavailable },
        reader: database.ok
          ? new DbPublishedBenchmarkReader(database.db)
          : {
              currentPublicReleaseId: unavailable,
              listReleaseCurves: unavailable,
              findReleaseCurve: unavailable,
              findPublishedCurve: unavailable,
            },
      })
    }
    return benchmarkRoutes[id](request, context)
  }
}
async function unavailable(): Promise<never> {
  throw new PlatformError('PLATFORM_NOT_CONFIGURED')
}

/** 번들 최신 모델 성능 스냅숏의 원문 해시다. 스냅숏 JSON의 source.request.sha256을 읽는다. */
async function bundledModelPerformanceSource() {
  const document = (await loadLatestModelPerformanceDocument()) as {
    source?: { request?: { sha256?: unknown } }
  }
  const sha256 = document.source?.request?.sha256
  if (typeof sha256 !== 'string') throw new PlatformError('INTERNAL_ERROR')
  return { snapshotId: LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID, sha256 }
}

/**
 * 출처 그룹별 예약 작업의 구성이다(2D 7-4). 집계기 그룹은 수집 뒤 집계기 교차 검증을, 성능 그룹은 Epoch AI 성능 자료의
 * 변경 확인을 실행한다. 두 확인 작업은 결과만 저장하고, 발행 후보를 만들지 않는다.
 */
function ingestionGroups(): IngestionGroupSettings {
  const database = getDatabase(getServerContainer().config)
  const clock = new SystemClock()
  return {
    names: INGESTION_GROUP_SCHEDULES.map(({ group }) => group),
    groupOf: sourceGroupOf,
    checks: (group): readonly ScheduledCheck[] => {
      if (!database.ok) return []
      const checks = new DbScheduledCheckStore(database.db)
      if (group === 'aggregators')
        return [
          new RunAggregatorCrossCheck({
            prices: new DbPublishedPriceReader(database.db),
            feeds: createAggregatorFeeds(),
            checks,
            clock,
          }),
        ]
      if (group === 'benchmarks')
        return [
          new CheckModelPerformanceSource({
            source: {
              fingerprint: async () => {
                const { request } = await new EpochBenchmarkConnector().getBenchmarkData()
                return {
                  sha256: request.sha256,
                  bytes: request.bytes,
                  retrievedAt: request.retrievedAt,
                }
              },
            },
            bundled: bundledModelPerformanceSource,
            checks,
            clock,
          }),
        ]
      return []
    },
  }
}

let ingestionRoutes: ReturnType<typeof createIngestionRoutes> | null = null
/**
 * 수집 실행·재개·일일 예약 수집 경로(I2, I5, I6)의 구성이다. 예약 수집은 CRON_SECRET이 있고, Production 배포이며,
 * INGESTION_CRON_ENABLED가 true일 때만 실행한다. 따라서 미리보기와 복원 확인 배포는 같은 키로도 수집하지 않는다.
 */
export function ingestionRoute(id: IngestionRouteId): NextRouteHandler {
  return (request, context) => {
    const dependencies = catalogDependencies()
    ingestionRoutes ??= createIngestionRoutes({
      ...dependencies,
      pipeline: referencePipeline(dependencies),
      clock: new SystemClock(),
      cron: {
        secret: process.env.CRON_SECRET ?? null,
        production: process.env.VERCEL_ENV === 'production',
        enabled: process.env.INGESTION_CRON_ENABLED === 'true',
      },
      groups: ingestionGroups(),
    })
    return ingestionRoutes[id](request, context)
  }
}

function referencePipeline(dependencies: ReturnType<typeof catalogDependencies>) {
  const database = getDatabase(getServerContainer().config)
  return new RunReferenceDataPipeline({
    ...dependencies,
    onTransition: (execution, code, requestId) =>
      dependencies.log(
        JSON.stringify({ event: 'reference_pipeline', requestId, code, ...execution }),
      ),
    performance: new ModelPerformanceReview({
      ...dependencies,
      compiler: new CandidateModelPerformanceCompiler(),
    }),
    clock: new SystemClock(),
    publishManifest: async (expectedReleaseId) => {
      if (!database.ok) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
      const manifest = await new PublishDataManifest({
        store: new DbPublishedManifestStore(database.db),
        reader: new DbPublicManifestAssets(database.db),
        ids: dependencies.ids,
        hasher: dependencies.hasher,
        clock: new SystemClock(),
      }).execute()
      if (
        expectedReleaseId !== null &&
        !(await new DbPublicManifestAssets(database.db).descendsFrom(
          manifest.assets.find((asset) => asset.kind === 'catalog')?.revisionId ?? '',
          expectedReleaseId,
        ))
      )
        throw new PlatformError(
          'VALIDATION_FAILED',
          '발행한 가격이 공통 자료 묶음에 포함되지 않았습니다.',
        )
      return manifest
    },
  })
}

let referenceDataRoutes: ReturnType<typeof createReferenceDataRoutes> | null = null
export function referenceDataRoute(
  id: keyof ReturnType<typeof createReferenceDataRoutes>,
): NextRouteHandler {
  return async (request, context) => {
    const dependencies = catalogDependencies()
    const database = getDatabase(getServerContainer().config)
    if (!database.ok || !(await new DbPublishedManifestStore(database.db).available()))
      return defineRoute(
        {
          method: request.method === 'POST' ? 'POST' : 'GET',
          route: '/api/reference-data',
          handle: async ({ params }) => {
            if (database.ok || (id !== 'current' && id !== 'snapshot'))
              throw new PlatformError('PLATFORM_NOT_CONFIGURED')
            const local = await readLocalReferenceManifest(
              id === 'snapshot' ? String(params.snapshotId) : undefined,
            )
            if (!local) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
            return { status: 200, body: local, headers: { 'Cache-Control': 'no-store' } }
          },
        },
        dependencies,
      )(request, context)
    referenceDataRoutes ??= createReferenceDataRoutes({
      ...dependencies,
      clock: new SystemClock(),
      manifests: new DbPublishedManifestStore(database.db),
      pipeline: referencePipeline(dependencies),
      resumeCollection: (context, runId, deadline) =>
        new ResumeSourceRun({
          ...dependencies,
          executor: {
            execute: (ctx, id) =>
              new ExecuteSourceRun({ ...dependencies, clock: new SystemClock() }).execute(ctx, id, {
                deadline,
              }),
          },
        }).execute(context, runId),
      publishManifest: () =>
        new PublishDataManifest({
          store: new DbPublishedManifestStore(database.db),
          reader: new DbPublicManifestAssets(database.db),
          ids: dependencies.ids,
          hasher: dependencies.hasher,
          clock: new SystemClock(),
        }).execute(),
    })
    return referenceDataRoutes[id](request, context)
  }
}

function catalogDependencies() {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<CatalogTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  const hasher = new NodeSha256Hasher()
  const source = database.ok ? new DbReleaseDocumentSource(database.db) : { read: async () => null }
  return {
    ...container.routes,
    ...container.identity(unitOfWork),
    unitOfWork,
    requestNow: () => new Date(),
    ids: new CryptoIdGenerator(),
    hasher,
    compiler: new DocumentReleaseCompiler(source),
    estimator: new EngineImpactEstimator(source, hasher),
    evidence: database.ok ? new DbEvidenceStore(database.db) : new UnavailableEvidenceStore(),
    fileParser: new ReferencePriceFileParser(),
    connectors: new RegisteredSourceConnectors(),
    ...(database.ok ? { scheduledChecks: new DbScheduledCheckStore(database.db) } : {}),
    // 2026-09-29 결정(D1)에 따라 작성자도 승인할 수 있다. 분리가 필요하면 이 값을 true로 바꾼다.
    requireSeparateApprover: false,
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}
