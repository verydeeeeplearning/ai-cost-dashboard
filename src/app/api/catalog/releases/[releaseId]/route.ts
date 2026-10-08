import { getServerContainer } from '@/infrastructure/config/server-container'
import { createCatalogReleaseRoute } from '@/infrastructure/http/routes/catalog'
import type { NextRouteHandler, RouteHandler } from '@/infrastructure/http/route'

export const dynamic = 'force-dynamic'

let handler: RouteHandler | null = null

export function GET(request: Request, context: Parameters<NextRouteHandler>[1]): Promise<Response> {
  handler ??= createCatalogReleaseRoute(getServerContainer())
  return handler(request, context)
}
