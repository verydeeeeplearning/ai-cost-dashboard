import { getServerContainer } from '@/infrastructure/config/server-container'
import { createHealthRoute } from '@/infrastructure/http/routes/health'
import type { NextRouteHandler, RouteHandler } from '@/infrastructure/http/route'

// 요청마다 DB 상태를 확인하므로, /api/health 응답을 빌드 결과에 정적 응답으로 저장하지 않는다.
export const dynamic = 'force-dynamic'

let handler: RouteHandler | null = null

export function GET(request: Request, context: Parameters<NextRouteHandler>[1]): Promise<Response> {
  handler ??= createHealthRoute(getServerContainer())
  return handler(request, context)
}
