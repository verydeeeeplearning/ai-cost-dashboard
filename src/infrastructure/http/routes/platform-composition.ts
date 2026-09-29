import 'server-only'
import type {
  IdentityTransactionalPorts,
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type { RouteHandler } from '@/infrastructure/http/route'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import {
  createProjectApiRoutes,
  type ProjectApiRouteId,
  type ProjectApiDependencies,
} from './project-api'
import { createBudgetApiRoutes, type BudgetApiRouteId } from './budget-api'
import { createPublicLinkApiRoutes, type PublicLinkRouteId } from './public-link-api'
import { CryptoTokenGenerator } from '@/infrastructure/system/crypto-token-generator'
import { createImportApiRoute } from './import-api'
import { createOrganizationApiRoutes, type OrganizationApiRouteId } from './organization-api'
import { createPlatformRoleApiRoutes, type PlatformRoleRouteId } from './platform-role-api'
import { createPublishedCatalogRoutes } from './published-catalog'

let publishedCatalogRoutes: ReturnType<typeof createPublishedCatalogRoutes> | null = null
export function publishedCatalogRoute(id: 'P1' | 'P14'): RouteHandler {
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
export function platformRoleRoute(id: PlatformRoleRouteId): RouteHandler {
  return (request, context) => {
    roleRoutes ??= createPlatformRoleApiRoutes(identityDependencies())
    return roleRoutes[id](request, context)
  }
}
let projectRoutes: ReturnType<typeof createProjectApiRoutes> | null = null
let budgetRoutes: ReturnType<typeof createBudgetApiRoutes> | null = null
let publicLinkRoutes: ReturnType<typeof createPublicLinkApiRoutes> | null = null
let imports: RouteHandler | null = null
export function importRoute(): RouteHandler {
  return (request, context) => {
    imports ??= createImportApiRoute(projectDependencies())
    return imports(request, context)
  }
}
export function publicLinkRoute(id: PublicLinkRouteId): RouteHandler {
  return (request, context) => {
    publicLinkRoutes ??= createPublicLinkApiRoutes({
      ...projectDependencies(),
      tokens: new CryptoTokenGenerator(),
    })
    return publicLinkRoutes[id](request, context)
  }
}

export function budgetRoute(id: BudgetApiRouteId): RouteHandler {
  return (request, context) => {
    budgetRoutes ??= createBudgetApiRoutes(projectDependencies())
    return budgetRoutes[id](request, context)
  }
}

export function projectRoute(id: ProjectApiRouteId): RouteHandler {
  return (request, context) => {
    projectRoutes ??= buildProjectRoutes()
    return projectRoutes[id](request, context)
  }
}

function buildProjectRoutes(): ReturnType<typeof createProjectApiRoutes> {
  return createProjectApiRoutes(projectDependencies())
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
  const hasher = new Sha256Hasher()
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
export function platformRoute(id: OrganizationApiRouteId): RouteHandler {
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
            hasher: new Sha256Hasher(),
          },
        }
      : {}),
  }
}
