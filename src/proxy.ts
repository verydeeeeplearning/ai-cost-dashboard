import { clerkMiddleware } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { authorizedParties } from '@/infrastructure/auth/authorized-parties'

const clerkProxy =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
    ? clerkMiddleware({ authorizedParties: authorizedParties(process.env) })
    : null

/** 공개 경로는 Proxy에 들어오지 않고, 인증 미설정 시 보호 경로도 통과시켜 API가 503을 반환한다. */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return clerkProxy === null ? NextResponse.next() : clerkProxy(request, event)
}

/**
 * 공개 기준정보 조회(/api/catalog의 current·models·releases)와 발행 성능 곡선 조회·선택(/api/benchmarks, K1~K3)은
 * 제외하고, 가격 관리·원문 근거·감사·철회 경로는 로그인 정보를 읽어야 하므로 다시 포함한다. 예약 수집(/api/internal)은
 * 사용자 세션 대신 CRON_SECRET만 사용하므로 제외한다.
 */
export const config = {
  matcher: [
    '/api/((?!health(?:/|$)|catalog(?:/|$)|benchmarks(?:/|$)|internal(?:/|$)|shared-revision(?:/|$)|webhooks(?:/|$)).*)',
    '/api/catalog/(change-sets|evidence|audit)(.*)',
    '/api/catalog/releases/([^/]+)/withdraw',
  ],
}
