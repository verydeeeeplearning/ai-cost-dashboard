import 'server-only'
import {
  enterpriseCapabilities,
  type EnterpriseCapabilities,
} from '@/application/enterprise/capabilities'
import { GetCatalogRelease } from '@/application/platform/catalog/get-catalog-release'
import { GetCurrentCatalog } from '@/application/platform/catalog/get-current-catalog'
import { GetPlatformHealth } from '@/application/platform/use-cases/health/get-platform-health'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type { IdentityProvider } from '@/application/platform/ports/identity-provider'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { HardwareSources } from '@/application/scenario/hardware-references'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import {
  parsePlatformConfig,
  type EnvironmentVariables,
  type PlatformConfig,
} from '@/infrastructure/config/platform-config'
import { getDatabase } from '@/infrastructure/db/client'
import { ClerkCurrentActor } from '@/infrastructure/auth/clerk-current-actor'
import { ClerkIdentityProvider } from '@/infrastructure/auth/clerk-identity-provider'
import { DrizzleDatabaseHealth, type SqlExecutor } from '@/infrastructure/db/database-health'
import {
  selectCatalogRepositories,
  type CatalogRepositories,
} from '@/infrastructure/db/repositories/catalog-repositories'
import type { RouteDependencies } from '@/infrastructure/http/route'
import { UnconfiguredCurrentActor } from '@/infrastructure/http/unconfigured-current-actor'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { BundledCompanionData } from '@/infrastructure/reference-data/current-data'
import { ReleaseBenchmarkRepository } from '@/infrastructure/reference-data/release-benchmark-snapshots'
import { ReleaseGpuPriceCatalogs } from '@/infrastructure/reference-data/release-gpu-price-catalogs'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import { createBundledModelPerformanceRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
import { PublishedModelPerformanceRepository } from '@/infrastructure/reference-data/published-model-performance-repository'
import { DrizzleModelPerformancePublicationStore } from '@/infrastructure/db/repositories/model-performance-publication-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

/** 서버의 유스케이스와 Route Handler 공통 처리 함수의 의존성이다. */
export interface ServerContainer {
  readonly modelPerformance: ModelPerformanceRepository
  readonly config: PlatformConfig
  readonly routes: RouteDependencies
  readonly getPlatformHealth: GetPlatformHealth
  readonly catalog: ServerCatalog | null
  readonly organizationCatalog: (
    organizationId: string,
    actorUserId: string,
  ) => CatalogRepositories | null
  readonly identity: (unitOfWork: UnitOfWork<IdentityTransactionalPorts>) => ServerIdentity
  /**
   * 하드웨어 대안(형식 4)의 벤치마크 스냅숏과 자체 운영 후보 모델이다. DB가 있으면 번들 스냅숏과 공개 발행 릴리스의
   * 스냅숏(release-<릴리스 ID>)을 함께 제공한다(2C 5-7). 저장 개정본의 계산이 브라우저 앱과 같은 스냅숏을
   * 사용하므로, 같은 입력은 같은 결과를 만든다.
   */
  readonly hardware: Required<HardwareSources>
  /** 공개 발행 릴리스의 성능 스냅숏이다(K4). DB가 없으면 null이다. */
  readonly releaseBenchmarks: ReleaseBenchmarkRepository | null
  /** 공개 발행 릴리스의 GPU 가격 목록이다(K5, 2D 7-3). DB가 없으면 null이다. */
  readonly releaseGpuPrices: ReleaseGpuPriceCatalogs | null
}

export interface ServerIdentity {
  readonly currentActor: CurrentActorPort
  readonly identityProvider: IdentityProvider
}

export interface ServerCatalog extends CatalogRepositories {
  readonly getCurrentCatalog: GetCurrentCatalog
  readonly getCatalogRelease: GetCatalogRelease
  readonly listModelCatalog: ListModelCatalog
}

export interface ServerContainerOptions {
  /** DB 인스턴스다. 테스트는 PGlite 인스턴스를 주입한다. 반면 database를 지정하지 않으면, 설정의 연결 풀을 사용한다. */
  readonly database?: SqlExecutor
  /** 상태 확인의 제한 시간이다. 테스트에서만 제한 시간을 변경한다. */
  readonly healthTimeoutMs?: number
  readonly log?: (line: string) => void
}

const UNCONFIGURED: PlatformConfig = Object.freeze({
  database: null,
  auth: null,
  required: [],
  platformAdminEmails: [],
})

/**
 * 서버 구성 루트다. 환경 변수로 설정을 해석하고, 포트 구현을 유스케이스에 연결한다. 설정 해석이 실패하면, 문제의 변수
 * 이름만 로그에 기록하고, 모든 구성 요소를 미설정으로 처리한다. 설정 누락은 배포 절차(db:deploy)가 빌드 단계에서
 * 먼저 확인하므로, 실행 중에는 미설정 모드로 조회 기능을 유지한다.
 */
export function createServerContainer(
  env: EnvironmentVariables,
  options: ServerContainerOptions = {},
): ServerContainer {
  const log = options.log ?? ((line: string) => console.log(line))
  const parsed = parsePlatformConfig(env)
  if (!parsed.ok) {
    log(
      JSON.stringify({
        event: 'platform_config_invalid',
        variables: parsed.issues.map((issue) => issue.variable),
      }),
    )
  }
  const config = parsed.ok ? parsed.config : UNCONFIGURED
  const executor = config.database === null ? null : (options.database ?? connect(config))
  const repositories = selectCatalogRepositories(executor)
  const publishedModelPerformance =
    repositories === null
      ? null
      : new PublishedModelPerformanceRepository(
          new DrizzleModelPerformancePublicationStore(executor as PlatformDatabase),
        )
  const releaseBenchmarks =
    repositories === null
      ? null
      : new ReleaseBenchmarkRepository({
          reader: repositories.publishedBenchmarks,
          hasher: new NodeSha256Hasher(),
        })
  const releaseGpuPrices =
    repositories === null
      ? null
      : new ReleaseGpuPriceCatalogs({ reader: repositories.publishedPrices })
  const hardware = Object.freeze({
    benchmarks: releaseBenchmarks ?? createBundledBenchmarkRepository(),
    candidates: createBundledCandidateRepository(),
  })
  const catalog: ServerCatalog | null =
    repositories === null
      ? null
      : Object.freeze({
          ...repositories,
          getCurrentCatalog: new GetCurrentCatalog({
            ...repositories,
            companions: new BundledCompanionData(
              () => releaseBenchmarks!.latestSnapshotId(),
              () => releaseGpuPrices!.latestCatalogId(),
              () => publishedModelPerformance!.currentSnapshotId(),
            ),
          }),
          getCatalogRelease: new GetCatalogRelease(repositories),
          listModelCatalog: new ListModelCatalog({
            referenceData: repositories.referenceData,
            catalogs: repositories.modelCatalogs,
            ...hardware,
          }),
        })
  const ids = new CryptoIdGenerator()
  return Object.freeze({
    config,
    catalog,
    hardware,
    releaseBenchmarks,
    releaseGpuPrices,
    modelPerformance: publishedModelPerformance ?? createBundledModelPerformanceRepository(),
    organizationCatalog: (organizationId: string, actorUserId: string) =>
      selectCatalogRepositories(executor, {
        kind: 'organization',
        organizationId: organizationId.toLowerCase(),
        actorUserId: actorUserId.toLowerCase(),
      }),
    identity: (unitOfWork: UnitOfWork<IdentityTransactionalPorts>): ServerIdentity =>
      config.auth === null
        ? {
            currentActor: new UnconfiguredCurrentActor(),
            identityProvider: {
              verifiedProfile: async () => {
                throw new PlatformError('PLATFORM_NOT_CONFIGURED')
              },
            },
          }
        : {
            currentActor: new ClerkCurrentActor(unitOfWork),
            identityProvider: new ClerkIdentityProvider(),
          },
    routes: Object.freeze({
      config,
      requestId: () => ids.next(),
      now: () => performance.now(),
      log,
    }),
    getPlatformHealth: new GetPlatformHealth({
      database: executor === null ? null : new DrizzleDatabaseHealth(executor),
      authConfigured: config.auth !== null,
      region: env.VERCEL_REGION ?? null,
      commitSha: env.VERCEL_GIT_COMMIT_SHA ?? null,
      ...(options.healthTimeoutMs === undefined ? {} : { timeoutMs: options.healthTimeoutMs }),
    }),
  })
}

function connect(config: PlatformConfig): SqlExecutor | null {
  const result = getDatabase(config)
  return result.ok ? result.db : null
}

let serverContainer: ServerContainer | null = null

/** Route Handler가 사용하는 서버 구성이다. 첫 요청에서 process.env로 만든다. */
export function getServerContainer(): ServerContainer {
  serverContainer ??= createServerContainer(process.env)
  return serverContainer
}

/** 저장 허용은 자료군별로 명시한다. 읽기와 구형 계산 경로의 동작은 이 설정과 독립적이다. */
export function getEnterpriseCapabilities(): EnterpriseCapabilities {
  return enterpriseCapabilities({
    services: process.env.ENTERPRISE_SERVICE_WRITES_ENABLED === 'true',
    decisions: process.env.ENTERPRISE_DECISION_WRITES_ENABLED === 'true',
    decision_evaluations: process.env.ENTERPRISE_EVALUATION_WRITES_ENABLED === 'true',
    resources: process.env.ENTERPRISE_RESOURCE_WRITES_ENABLED === 'true',
    commercial_contracts: process.env.ENTERPRISE_CONTRACT_WRITES_ENABLED === 'true',
    portfolios: process.env.ENTERPRISE_PORTFOLIO_WRITES_ENABLED === 'true',
    measurements: process.env.ENTERPRISE_MEASUREMENT_WRITES_ENABLED === 'true',
    values: process.env.ENTERPRISE_VALUE_WRITES_ENABLED === 'true',
    revenue: process.env.ENTERPRISE_REVENUE_WRITES_ENABLED === 'true',
    tca: process.env.ENTERPRISE_TCA_WRITES_ENABLED === 'true',
    operations: process.env.ENTERPRISE_OPERATIONS_WRITES_ENABLED === 'true',
    workload_mappings: process.env.ENTERPRISE_WORKLOAD_MAPPING_WRITES_ENABLED === 'true',
    billing_scope: process.env.ENTERPRISE_BILLING_SCOPE_WRITES_ENABLED === 'true',
    provider_offerings: process.env.ENTERPRISE_PROVIDER_OFFERING_WRITES_ENABLED === 'true',
  })
}
