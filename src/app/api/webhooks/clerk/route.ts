import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { createClerkWebhookRoute } from '@/infrastructure/auth/clerk-webhook'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import type { NextRouteHandler, RouteHandler } from '@/infrastructure/http/route'

let handler: RouteHandler | null = null

function webhookRoute(): RouteHandler {
  if (handler !== null) return handler
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unitOfWork: UnitOfWork<IdentityTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : {
        run: async () => {
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        },
      }
  handler = createClerkWebhookRoute({
    ...container.routes,
    unitOfWork,
    signingSecret: container.config.auth?.webhookSigningSecret ?? null,
    requestNow: () => new Date(),
  })
  return handler
}

export const POST: NextRouteHandler = (request, context) => webhookRoute()(request, context)
