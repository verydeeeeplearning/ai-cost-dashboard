import type { ServerContainer } from '@/infrastructure/config/server-container'
import { defineRoute, type RouteHandler } from '@/infrastructure/http/route'

/** A1 GET /api/health: 설정 상태와 DB 응답을 반환한다. DB를 확인하지 못해도 200으로 응답한다. */
export function createHealthRoute(container: ServerContainer): RouteHandler {
  return defineRoute(
    {
      method: 'GET',
      route: '/api/health',
      handle: async () => ({ status: 200, body: await container.getPlatformHealth.execute() }),
    },
    container.routes,
  )
}
