import 'server-only'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { UnconfiguredCurrentActor } from '@/infrastructure/http/unconfigured-current-actor'
import type { RouteHandler } from '@/infrastructure/http/route'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createOrganizationApiRoutes, type OrganizationApiRouteId } from './organization-api'

let routes: ReturnType<typeof createOrganizationApiRoutes> | null = null

/** Next.js 경로 파일은 요청 때 서버 구성을 조립하고, 이후 같은 함수 인스턴스에서 재사용한다. */
export function platformRoute(id: OrganizationApiRouteId): RouteHandler {
  return (request, context) => {
    routes ??= buildRoutes()
    return routes[id](request, context)
  }
}

function buildRoutes(): ReturnType<typeof createOrganizationApiRoutes> {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<IdentityTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  return createOrganizationApiRoutes({
    ...container.routes,
    requestNow: () => new Date(),
    currentActor: new UnconfiguredCurrentActor(),
    identityProvider: {
      verifiedProfile: async () => {
        throw new PlatformError('PLATFORM_NOT_CONFIGURED')
      },
    },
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
  })
}
